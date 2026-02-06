import {
  forwardRef,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { CreateCustomHyatusDto } from './dto/create-custom-hyatus.dto';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InjectModel } from '@nestjs/mongoose';
import { Listing, ListingDocument } from 'src/pms/schemas/listing.schema';
import { Model } from 'mongoose';
import { MarketService } from 'src/market/market.service';
import {
  Log,
  LogDocument,
  LogStatus,
  LogTypes,
} from 'src/pms/schemas/logs.schema';
import { CronTaskService } from 'src/cron-tasks/task.service';

@Injectable()
export class CustomHyatusService {
  private readonly logger = new Logger(CustomHyatusService.name);

  constructor(
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    @InjectDataSource() private dataSource: DataSource,
    @Inject(forwardRef(() => MarketService))
    private marketService: MarketService,
    @Inject(forwardRef(() => CronTaskService))
    private cronTaskService: CronTaskService,
    @InjectModel(Log.name, 'listings')
    private logModel: Model<LogDocument>,
  ) {}

  /**
   * Create or update block reservations for all sub-units of a multi-unit property
   */
  async createOrUpdateFutureBlock(
    createCustomHyatusDto: CreateCustomHyatusDto,
  ) {
    const { multiUnitId } = createCustomHyatusDto;

    const actionLogger = async (
      externalListingId: string,
      message: string,
      status: LogStatus,
      level: number,
    ) => {
      await this.logModel.create({
        externalListingId,
        log: message,
        type: LogTypes.ListingLog,
        status,
        level,
      });
    };

    try {
      // 1. Fetch all sub-units for the multi-unit property
      const subUnits = await this.listingModel
        .find({
          parentListingId: multiUnitId,
          typeOfUnit: 'MTL_CHILD',
        })
        .exec();

      if (!subUnits || subUnits.length === 0) {
        throw new HttpException(
          `No sub-units found for multi-unit ID: ${multiUnitId}`,
          HttpStatus.NOT_FOUND,
        );
      }

      const results = [];
      const errors = [];

      // 2. Get future days parameter from price settings
      const futureParam = await this.marketService.findPriceParams({
        propertId: multiUnitId,
      });

      const unblockParam =
        futureParam.data.find(
          (item) => item.unblock_future_months_start !== undefined,
        )?.unblock_future_months_start?.value || '275';

      const unblockDays = parseInt(unblockParam, 10) || 271;
      this.logger.log(
        `Using unblock days: ${unblockDays} for multiUnit: ${multiUnitId}`,
      );

      // 3. Calculate future date range
      const today = new Date();
      const checkInDate = new Date(today);
      checkInDate.setDate(today.getDate() + unblockDays);

      const checkOutDate = new Date(checkInDate);
      checkOutDate.setFullYear(checkOutDate.getFullYear() + 2);

      const formatDate = (date: Date) => date.toISOString().split('T')[0];
      const dateFrom = formatDate(checkInDate);
      const dateTo = formatDate(checkOutDate);

      this.logger.log(`Future block range: ${dateFrom} to ${dateTo}`);

      // 4. Process each sub-unit
      for (const subUnit of subUnits) {
        try {
          const propertyId = subUnit.externalListingId;

          // 5. Check for existing future block
          const existingBlock = await this.dataSource.query(
            `SELECT reservation_id 
             FROM reservations 
             WHERE property_id = ? 
               AND subtype = 'FUTURE_BLOCK'
             LIMIT 1`,
            [propertyId],
          );

          // 6. Calculate length of stay
          const lengthOfStay = Math.ceil(
            (checkOutDate.getTime() - checkInDate.getTime()) /
              (1000 * 60 * 60 * 24),
          );

          if (existingBlock?.length > 0) {
            // 7A. Update existing block
            const reservationId = existingBlock[0].reservation_id;
            await this.dataSource.query(
              `UPDATE reservations
               SET date_from = ?,
                   date_to = ?,
                   comments = 'GPT Pricing Block - Updated',
                   last_mod = NOW(),
                   channel_name = 'GPT Pricing',
                   subtype = 'FUTURE_BLOCK'
               WHERE reservation_id = ?`,
              [dateFrom, dateTo, reservationId],
            );
            results.push({
              propertyId,
              reservationId,
              action: 'updated',
              dateFrom,
              dateTo,
            });
            await actionLogger(
              propertyId,
              `Updated FUTURE_BLOCK reservation ${reservationId}`,
              LogStatus.Success,
              1,
            );
          } else {
            // 7B. Create new block
            const reservationId = this.generateBlockReservationId();

            await this.dataSource.query(
              `INSERT INTO reservations (
                  reservation_id, property_id, multiunit_id,
                  date_from, date_to,
                  number_of_guests, client_price, already_paid,
                  name, sur_name, email,
                  reservation_status, comments, channel_name,
                  subtype, last_mod, date_inquiry_created
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
              [
                reservationId,
                propertyId,
                multiUnitId,
                dateFrom,
                dateTo,
                1, // number_of_guests
                0, // client_price
                0, // already_paid
                'GPT', // name
                'Pricing', // sur_name
                'gpt-pricing@system.local', // email
                'Block', // reservation_status
                'GPT Pricing Block', // comments
                'GPT Pricing', // channel_name
                'FUTURE_BLOCK', // subtype
              ],
            );

            await this.cronTaskService.handleReservationSync30Cron();

            results.push({
              propertyId,
              reservationId,
              action: 'created',
              dateFrom,
              dateTo,
              lengthOfStay,
            });

            await actionLogger(
              propertyId,
              `Created FUTURE_BLOCK reservation ${reservationId}`,
              LogStatus.Success,
              1,
            );
          }
        } catch (subUnitError) {
          // 8. Handle errors per sub-unit
          const errorMsg = `Error processing ${subUnit.externalListingId}: ${subUnitError.message}`;
          errors.push({
            propertyId: subUnit.externalListingId,
            error: errorMsg,
          });

          await actionLogger(
            subUnit.externalListingId,
            errorMsg,
            LogStatus.Error,
            4,
          );
        }
      }

      // 9. Return final results
      return {
        success: true,
        message: `Processed ${results.length} sub-units`,
        multiUnitId,
        dateFrom,
        dateTo,
        results,
        errors: errors.length > 0 ? errors : undefined,
      };
    } catch (error) {
      // 10. Handle main error
      const errorMsg = `Future block failed: ${error.message}`;
      this.logger.error(errorMsg);
      throw new HttpException(errorMsg, HttpStatus.BAD_REQUEST);
    }
  }

  /**
   * Generate a unique alphanumeric reservation ID for block reservations
   * Uses timestamp + random string to ensure uniqueness
   */
  private generateBlockReservationId(): string {
    const timestamp = Date.now().toString(36); // Convert timestamp to base36
    const randomStr = Math.random().toString(36).substring(2, 8); // 6 random chars
    return `BLK${timestamp}${randomStr}`.toUpperCase();
  }
}
