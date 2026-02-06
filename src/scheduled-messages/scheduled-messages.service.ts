import {
  Injectable,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { DataSource } from 'typeorm';
import { firstValueFrom } from 'rxjs';
import {
  GetScheduledMessagesQueryDto,
  GetScheduledMessagesResponseDto,
  ExecutionDto,
  ExecutionStatsResponseDto,
  StatusCountDto,
  CreateScheduledMessageDto,
  CreateScheduledMessageResponseDto,
  StopScheduledMessageDto,
  StopScheduledMessageResponseDto,
  GetGuestsQueryDto,
  GetGuestsResponseDto,
  GuestDto,
  MessageTemplatePreviewDto,
  CreateScheduledMessageBulkDto,
  CreateScheduledMessageBulkResponseDto,
  FlowBulkRequestDto,
  FlowBulkResponseDto,
  FlowDeliveryMode,
} from './dto/get-scheduled-messages.dto';
import { MessageTemplatesService } from '../message-templates/message-templates.service';
import { AutoMessagesService } from '../auto-messages/auto-messages.service';
import { CreateAutoMessagesDto } from '../auto-messages/dto/create-auto-messages.dto';

@Injectable()
export class ScheduledMessagesService {
  private readonly logger = new Logger(ScheduledMessagesService.name);
  private readonly AWS_API_URL =
    'https://kv5mpw09jd.execute-api.us-east-1.amazonaws.com/dev/executions';
  private readonly AWS_STOP_API_URL =
    'https://kv5mpw09jd.execute-api.us-east-1.amazonaws.com/dev/executions/stop';
  private readonly AWS_API_KEY = 'ink1iR38si3STeOc5OHWm2WM4uA6Ko1K4lQiGwPG';
  private readonly EXECUTION_ARN =
    'arn:aws:iam::853093405386:role/auto-messages-dev-YourWateMachineStepFunctionsState-oyjxJYQ5g6a9';

  constructor(
    private readonly httpService: HttpService,
    private readonly dataSource: DataSource,
    private readonly messageTemplatesService: MessageTemplatesService,
    private readonly autoMessagesService: AutoMessagesService,
  ) {}

  /**
   * Parse execution name to extract reservation_id, mtId, and tempId
   * Example name: "res100143349613tempId35mtId37uniqueId1705320600000"
   */
  private parseExecutionName(name: string): {
    reservation_id?: string;
    mtId?: number;
    tempId?: number;
  } {
    const result: { reservation_id?: string; mtId?: number; tempId?: number } =
      {};

    // Extract reservation ID
    const resMatch = name.match(/res(\d+)/);
    if (resMatch) {
      result.reservation_id = resMatch[1];
    }

    // Extract mtId
    const mtIdMatch = name.match(/mtId(\d+)/);
    if (mtIdMatch) {
      result.mtId = parseInt(mtIdMatch[1], 10);
    }

    // Extract tempId
    const tempIdMatch = name.match(/tempId(\d+)/);
    if (tempIdMatch) {
      result.tempId = parseInt(tempIdMatch[1], 10);
    }

    return result;
  }

  /**
   * Get reservation details with all related data
   */
  private async getReservationDetails(
    reservationIds: string[],
  ): Promise<Map<string, any>> {
    if (reservationIds.length === 0) return new Map();

    const query = `
      SELECT 
        r.reservation_id,
        r.name as guest_name,
        r.sur_name as guest_surname,
        r.email as guest_email,
        r.phone as guest_phone,
        r.date_from,
        r.date_to,
        r.reservation_status,
        b.building_name as building,
        aa.internal_name,
        aa.multiunit_id,
        ma.city as city,
        ma.listing_name,
        c.idcities as city_id,
        c.abbreviation as city_abbreviation,
        c.timezone as city_timezone,
        c.state as city_state
      FROM reservations r
      LEFT JOIN perm_res pr ON r.reservation_id = pr.reservation_id
      INNER JOIN apartment_attributes aa ON r.property_id = aa.internal_name
      INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      LEFT JOIN buildings b ON b.building_name = ma.multi_building
      LEFT JOIN cities c ON ma.city = c.city
      WHERE r.reservation_id IN (${reservationIds.map(() => '?').join(',')})
    `;

    const reservations = await this.dataSource.query(query, reservationIds);

    const reservationMap = new Map();
    reservations.forEach((res: any) => {
      reservationMap.set(res.reservation_id, {
        reservation_id: res.reservation_id,
        guest_name: res.guest_name,
        guest_surname: res.guest_surname,
        guest_email: res.guest_email,
        guest_phone: res.guest_phone,
        building: res.building,
        internal_name: res.internal_name,
        multiunit_id: res.multiunit_id,
        city: res.city,
        city_id: res.city_id,
        city_abbreviation: res.city_abbreviation,
        city_timezone: res.city_timezone,
        city_state: res.city_state,
        listing_name: res.listing_name,
        date_from: res.date_from,
        date_to: res.date_to,
        reservation_status: res.reservation_status,
        perm_res_phone: res.perm_res_phone,
        perm_res_email: res.perm_res_email,
      });
    });

    return reservationMap;
  }

  /**
   * Get message template details
   */
  private async getMessageTemplates(
    mtIds: number[],
  ): Promise<Map<number, any>> {
    if (mtIds.length === 0) return new Map();

    const query = `
      SELECT 
        id,
        template_name,
        subject,
        message,
        send_as_sms,
        message_category,
        message_type,
        email_override
      FROM message_template
      WHERE id IN (${mtIds.map(() => '?').join(',')})
    `;

    const templates = await this.dataSource.query(query, mtIds);

    const templateMap = new Map();
    templates.forEach((template: any) => {
      templateMap.set(template.id, {
        id: template.id,
        template_name: template.template_name,
        subject: template.subject,
        message: template.message,
        message_preview: template.message
          ? template.message.substring(0, 200) +
            (template.message.length > 200 ? '...' : '')
          : '',
        send_as_sms: template.send_as_sms,
        message_category: template.message_category,
        message_type: template.message_type,
        email_override: template.email_override,
      });
    });

    return templateMap;
  }

  async findAll(
    query: GetScheduledMessagesQueryDto,
  ): Promise<GetScheduledMessagesResponseDto> {
    const {
      page = 1,
      limit = 10,
      status, // No default - shows all scheduled messages if not provided
      name,
      sort_order = 'DESC',
      sort_by = 'scheduledSendTime',
      buildingId,
      internalName,
      multiunitId,
      city,
      reservationId,
      mtId,
      guest_name,
      guest_email,
      reservation_status,
      check_in_date,
      check_out_date,
    } = query;

    // Convert pagination params to numbers
    const pageNum = Number(page);
    const limitNum = Number(limit);

    try {
      // Fetch data from AWS API
      this.logger.log('Fetching scheduled messages from AWS API');

      const response = await firstValueFrom(
        this.httpService.get(this.AWS_API_URL, {
          params: {
            execution_arn: this.EXECUTION_ARN,
          },
          headers: {
            'x-api-key': this.AWS_API_KEY,
          },
        }),
      );

      const { executions } = response.data;
      let filteredExecutions = executions as ExecutionDto[];

      // Parse execution names and enrich with IDs
      filteredExecutions = filteredExecutions.map((execution) => {
        const parsed = this.parseExecutionName(execution.name);
        return {
          ...execution,
          parsed_reservation_id: parsed.reservation_id,
          parsed_mtId: parsed.mtId,
          parsed_tempId: parsed.tempId,
        };
      });

      // Apply basic filters first
      if (status) {
        filteredExecutions = filteredExecutions.filter(
          (execution) =>
            execution.status.toLowerCase() === status.toLowerCase(),
        );
      }

      if (name) {
        filteredExecutions = filteredExecutions.filter((execution) =>
          execution.name.toLowerCase().includes(name.toLowerCase()),
        );
      }

      if (reservationId) {
        filteredExecutions = filteredExecutions.filter((execution) =>
          execution.parsed_reservation_id
            ?.toLowerCase()
            .includes(reservationId.toLowerCase()),
        );
      }

      if (mtId) {
        filteredExecutions = filteredExecutions.filter(
          (execution) => execution.parsed_mtId === mtId,
        );
      }

      // Get unique reservation IDs and mtIds for batch fetching
      const reservationIds = [
        ...new Set(
          filteredExecutions
            .map((ex) => ex.parsed_reservation_id)
            .filter(Boolean),
        ),
      ] as string[];

      const mtIds = [
        ...new Set(
          filteredExecutions.map((ex) => ex.parsed_mtId).filter(Boolean),
        ),
      ] as number[];

      // Fetch reservation and message template data
      const [reservationMap, templateMap] = await Promise.all([
        this.getReservationDetails(reservationIds),
        this.getMessageTemplates(mtIds),
      ]);

      // Enrich executions with reservation and template data
      filteredExecutions = filteredExecutions.map((execution) => {
        const enriched = { ...execution };

        if (execution.parsed_reservation_id) {
          enriched.reservation = reservationMap.get(
            execution.parsed_reservation_id,
          );
        }

        if (execution.parsed_mtId) {
          enriched.message_template = templateMap.get(execution.parsed_mtId);
        }

        return enriched;
      });

      // Apply reservation attribute filters
      if (buildingId) {
        filteredExecutions = filteredExecutions.filter((execution) =>
          execution.reservation?.building
            ?.toLowerCase()
            .includes(buildingId.toLowerCase()),
        );
      }

      if (internalName) {
        filteredExecutions = filteredExecutions.filter((execution) =>
          execution.reservation?.internal_name
            ?.toLowerCase()
            .includes(internalName.toLowerCase()),
        );
      }

      if (multiunitId) {
        filteredExecutions = filteredExecutions.filter(
          (execution) => execution.reservation?.multiunit_id === multiunitId,
        );
      }

      if (city) {
        filteredExecutions = filteredExecutions.filter((execution) =>
          execution.reservation?.city
            ?.toLowerCase()
            .includes(city.toLowerCase()),
        );
      }

      if (guest_name) {
        filteredExecutions = filteredExecutions.filter((execution) => {
          const fullName =
            `${execution.reservation?.guest_name || ''} ${execution.reservation?.guest_surname || ''}`.toLowerCase();
          return fullName.includes(guest_name.toLowerCase());
        });
      }

      if (guest_email) {
        filteredExecutions = filteredExecutions.filter((execution) =>
          execution.reservation?.guest_email
            ?.toLowerCase()
            .includes(guest_email.toLowerCase()),
        );
      }

      if (reservation_status) {
        filteredExecutions = filteredExecutions.filter(
          (execution) =>
            execution.reservation?.reservation_status?.toLowerCase() ===
            reservation_status.toLowerCase(),
        );
      }

      if (check_in_date) {
        filteredExecutions = filteredExecutions.filter(
          (execution) => execution.reservation?.date_from === check_in_date,
        );
      }

      if (check_out_date) {
        filteredExecutions = filteredExecutions.filter(
          (execution) => execution.reservation?.date_to === check_out_date,
        );
      }

      // Apply sorting
      const validSortOrder =
        sort_order.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
      filteredExecutions.sort((a, b) => {
        const dateA = new Date(a[sort_by]).getTime();
        const dateB = new Date(b[sort_by]).getTime();
        return validSortOrder === 'ASC' ? dateA - dateB : dateB - dateA;
      });

      // Calculate pagination
      const total = filteredExecutions.length;
      const totalPages = Math.ceil(total / limitNum);
      const offset = (pageNum - 1) * limitNum;
      const hasNext = pageNum < totalPages;
      const hasPrev = pageNum > 1;

      this.logger.debug(
        `Pagination: page=${pageNum}, limit=${limitNum}, total=${total}, offset=${offset}, totalPages=${totalPages}`,
      );

      // Apply pagination
      const paginatedExecutions = filteredExecutions.slice(
        offset,
        offset + limitNum,
      );

      return {
        count: total, // Use filtered total, not original AWS count
        data: paginatedExecutions,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total: total,
          totalPages: totalPages,
          hasNext: hasNext,
          hasPrev: hasPrev,
        },
      };
    } catch (error) {
      this.logger.error(
        'Error fetching scheduled messages from AWS API',
        error,
      );

      if (error.response) {
        throw new HttpException(
          {
            statusCode: error.response.status,
            message: 'Failed to fetch scheduled messages from AWS API',
            error: error.response.data,
          },
          error.response.status,
        );
      }

      throw new HttpException(
        {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Failed to fetch scheduled messages',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getStats(): Promise<ExecutionStatsResponseDto> {
    try {
      // Fetch data from AWS API
      this.logger.log('Fetching scheduled messages stats from AWS API');

      const response = await firstValueFrom(
        this.httpService.get(this.AWS_API_URL, {
          params: {
            execution_arn: this.EXECUTION_ARN,
          },
          headers: {
            'x-api-key': this.AWS_API_KEY,
          },
        }),
      );

      const { executions } = response.data;
      const executionList = executions as ExecutionDto[];

      // Calculate statistics
      const total_executions = executionList.length;

      // Count by status
      const statusCounts = new Map<string, number>();
      let succeeded_count = 0;
      let failed_count = 0;
      let running_count = 0;
      let other_count = 0;

      // Time-based counts
      const now = new Date();
      const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

      let last_24_hours = 0;
      let last_7_days = 0;
      let last_30_days = 0;

      // Duration calculation
      let totalDuration = 0;
      let durationCount = 0;

      // Dates
      let mostRecentDate: Date | null = null;
      let oldestDate: Date | null = null;

      executionList.forEach((execution) => {
        // Status counts
        const status = execution.status.toUpperCase();
        statusCounts.set(status, (statusCounts.get(status) || 0) + 1);

        if (status === 'SUCCEEDED') {
          succeeded_count++;
        } else if (status === 'FAILED') {
          failed_count++;
        } else if (status === 'RUNNING') {
          running_count++;
        } else {
          other_count++;
        }

        // Time-based counts
        const startDate = new Date(execution.startDate);
        if (startDate >= oneDayAgo) {
          last_24_hours++;
        }
        if (startDate >= sevenDaysAgo) {
          last_7_days++;
        }
        if (startDate >= thirtyDaysAgo) {
          last_30_days++;
        }

        // Duration calculation
        if (execution.stopDate) {
          const stopDate = new Date(execution.stopDate);
          const duration = (stopDate.getTime() - startDate.getTime()) / 1000; // in seconds
          totalDuration += duration;
          durationCount++;
        }

        // Track most recent and oldest
        if (!mostRecentDate || startDate > mostRecentDate) {
          mostRecentDate = startDate;
        }
        if (!oldestDate || startDate < oldestDate) {
          oldestDate = startDate;
        }
      });

      // Calculate success rate
      const success_rate =
        total_executions > 0
          ? Math.round((succeeded_count / total_executions) * 100 * 100) / 100
          : 0;

      // Calculate average duration
      const avg_duration_seconds =
        durationCount > 0
          ? Math.round((totalDuration / durationCount) * 100) / 100
          : undefined;

      // Create status breakdown
      const status_breakdown: StatusCountDto[] = Array.from(
        statusCounts.entries(),
      )
        .map(([status, count]) => ({ status, count }))
        .sort((a, b) => b.count - a.count);

      return {
        total_executions,
        succeeded_count,
        failed_count,
        running_count,
        other_count,
        success_rate,
        last_24_hours,
        last_7_days,
        last_30_days,
        avg_duration_seconds,
        status_breakdown,
        most_recent_execution: mostRecentDate
          ? mostRecentDate.toISOString()
          : undefined,
        oldest_execution: oldestDate ? oldestDate.toISOString() : undefined,
      };
    } catch (error) {
      this.logger.error('Error fetching stats from AWS API', error);

      if (error.response) {
        throw new HttpException(
          {
            statusCode: error.response.status,
            message: 'Failed to fetch stats from AWS API',
            error: error.response.data,
          },
          error.response.status,
        );
      }

      throw new HttpException(
        {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Failed to fetch stats',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async create(
    createDto: CreateScheduledMessageDto,
  ): Promise<CreateScheduledMessageResponseDto> {
    try {
      this.logger.log('Creating scheduled message execution via AWS API');

      let normalizedSendTime: string | undefined;
      if (
        typeof createDto.send_time === 'string' &&
        createDto.send_time.trim().length > 0
      ) {
        const sendTime = new Date(createDto.send_time);
        if (!isNaN(sendTime.getTime())) {
          const now = new Date();
          if (sendTime <= now) {
            throw new HttpException(
              {
                statusCode: HttpStatus.BAD_REQUEST,
                message: 'Send time must be in the future',
                error: 'INVALID_SEND_TIME',
              },
              HttpStatus.BAD_REQUEST,
            );
          }
          normalizedSendTime = sendTime.toISOString();
        } else {
          this.logger.warn(
            'Invalid send_time format provided. Ignoring send_time for this request.',
            {
              provided_send_time: createDto.send_time,
              reservation_id: createDto.reservation_id,
            },
          );
        }
      }

      // Prepare request body for AWS API
      const requestBody: Record<string, any> = {
        reservation_id: createDto.reservation_id,
        mtId: createDto.mtId,
        tempId: createDto.tempId,
      };

      if (normalizedSendTime) {
        requestBody.send_time = normalizedSendTime;
      }

      // Send POST request to AWS API
      const response = await firstValueFrom(
        this.httpService.post(this.AWS_API_URL, requestBody, {
          headers: {
            'x-api-key': this.AWS_API_KEY,
            'Content-Type': 'application/json',
          },
        }),
      );

      this.logger.log('Successfully created scheduled message execution', {
        reservation_id: createDto.reservation_id,
        send_time: normalizedSendTime ?? null,
        response: response.data,
      });

      // Return success response
      return {
        success: true,
        message: 'Scheduled message created successfully',
        executionArn:
          response.data?.executionArn || response.data?.execution_arn,
        reservation_id: createDto.reservation_id,
        send_time: normalizedSendTime ?? null,
        mtId: createDto.mtId,
        tempId: createDto.tempId,
      };
    } catch (error) {
      this.logger.error('Error creating scheduled message via AWS API', {
        error: error.message,
        requestBody: createDto,
      });

      if (error instanceof HttpException) {
        throw error;
      }

      if (error.response) {
        const statusCode =
          error.response.status || HttpStatus.INTERNAL_SERVER_ERROR;
        const errorMessage =
          error.response.data?.message || 'Failed to create scheduled message';

        throw new HttpException(
          {
            statusCode,
            message: errorMessage,
            error: error.response.data || 'AWS API Error',
          },
          statusCode,
        );
      }

      throw new HttpException(
        {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Failed to create scheduled message',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async createBulk(
    createBulkDto: CreateScheduledMessageBulkDto,
    userEmail?: string,
  ): Promise<CreateScheduledMessageBulkResponseDto> {
    try {
      this.logger.log(
        'Creating bulk scheduled message executions via AWS API',
        {
          reservation_count: createBulkDto.reservation_ids.length,
          send_time: createBulkDto.send_time,
          user: userEmail,
        },
      );

      let normalizedBulkSendTime: string | undefined;
      if (
        typeof createBulkDto.send_time === 'string' &&
        createBulkDto.send_time.trim().length > 0
      ) {
        const sendTime = new Date(createBulkDto.send_time);
        if (!isNaN(sendTime.getTime())) {
          const now = new Date();
          if (sendTime <= now) {
            throw new HttpException(
              {
                statusCode: HttpStatus.BAD_REQUEST,
                message: 'Send time must be in the future',
                error: 'INVALID_SEND_TIME',
              },
              HttpStatus.BAD_REQUEST,
            );
          }
          normalizedBulkSendTime = sendTime.toISOString();
        } else {
          this.logger.warn(
            'Invalid send_time format provided for bulk request. Ignoring send_time.',
            {
              provided_send_time: createBulkDto.send_time,
              reservation_count: createBulkDto.reservation_ids.length,
            },
          );
        }
      }

      // Validate reservation_ids array is not empty
      if (
        !createBulkDto.reservation_ids ||
        createBulkDto.reservation_ids.length === 0
      ) {
        throw new HttpException(
          {
            statusCode: HttpStatus.BAD_REQUEST,
            message: 'Reservation IDs array cannot be empty',
            error: 'INVALID_RESERVATION_IDS',
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      const results: CreateScheduledMessageResponseDto[] = [];
      const failedReservationIds: string[] = [];
      const failureDetails: Array<{
        reservation_id: string;
        status: number;
        message: string;
        response?: any;
      }> = [];
      let successfulCount = 0;
      let failedCount = 0;

      // Process each reservation ID
      for (const reservationId of createBulkDto.reservation_ids) {
        try {
          // Prepare request body for AWS API
          const requestBody: Record<string, any> = {
            reservation_id: reservationId,
            mtId: createBulkDto.mtId,
          };

          if (
            createBulkDto.tempId !== undefined &&
            createBulkDto.tempId !== null
          ) {
            requestBody.tempId = createBulkDto.tempId;
          }

          if (normalizedBulkSendTime) {
            requestBody.send_time = normalizedBulkSendTime;
          }

          this.logger.debug('Scheduling message request payload', {
            reservation_id: reservationId,
            request_body: requestBody,
          });

          // Send POST request to AWS API
          const response = await firstValueFrom(
            this.httpService.post(this.AWS_API_URL, requestBody, {
              headers: {
                'x-api-key': this.AWS_API_KEY,
                'Content-Type': 'application/json',
              },
            }),
          );

          // Add successful result
          results.push({
            success: true,
            message: 'Scheduled message created successfully',
            executionArn:
              response.data?.executionArn || response.data?.execution_arn,
            reservation_id: reservationId,
            send_time: normalizedBulkSendTime ?? null,
            mtId: createBulkDto.mtId,
            tempId: createBulkDto.tempId,
          });

          successfulCount++;

          this.logger.log('Successfully created scheduled message execution', {
            reservation_id: reservationId,
            send_time: normalizedBulkSendTime ?? null,
            response: response.data,
          });
        } catch (error) {
          const failureStatus =
            error?.response?.status ?? HttpStatus.BAD_GATEWAY;
          const failureMessage =
            error?.response?.data?.message ??
            error?.message ??
            'Failed to create scheduled message';

          // Add failed result
          results.push({
            success: false,
            message: failureMessage,
            reservation_id: reservationId,
            send_time: normalizedBulkSendTime ?? null,
            mtId: createBulkDto.mtId,
            tempId: createBulkDto.tempId,
          });

          failedReservationIds.push(reservationId);
          failedCount++;
          failureDetails.push({
            reservation_id: reservationId,
            status: failureStatus,
            message: failureMessage,
            response: error?.response?.data,
          });

          this.logger.error(
            'Error creating scheduled message for reservation',
            {
              reservation_id: reservationId,
              error: error.message,
              status: failureStatus,
              response: error.response?.data,
            },
          );
        }
      }

      // Determine overall success
      const overallSuccess = failedCount === 0;

      this.logger.log('Bulk scheduled message creation completed', {
        total_processed: createBulkDto.reservation_ids.length,
        successful_count: successfulCount,
        failed_count: failedCount,
        overall_success: overallSuccess,
      });

      if (!overallSuccess) {
        const primaryFailure = failureDetails[0];
        const statusCode = primaryFailure?.status ?? HttpStatus.BAD_GATEWAY;

        throw new HttpException(
          {
            statusCode,
            message: `Failed to create scheduled messages for ${failedCount} reservation(s)`,
            error: 'BULK_SCHEDULE_FAILED',
            failed_reservation_ids: failedReservationIds,
            details: failureDetails,
            results,
          },
          statusCode,
        );
      }

      // Log the bulk message operation
      try {
        await this.dataSource.query(
          `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, ?)`,
          [
            'bulk_message',
            createBulkDto.mtId.toString(),
            'bulk_message_sent',
            JSON.stringify({
              reservation_ids: createBulkDto.reservation_ids,
              mtId: createBulkDto.mtId,
              tempId: createBulkDto.tempId,
              send_time: createBulkDto.send_time,
              total_processed: createBulkDto.reservation_ids.length,
              successful_count: successfulCount,
              failed_count: failedCount,
              failed_reservation_ids: failedReservationIds,
              sent_by: userEmail || 'system',
              timestamp: new Date().toISOString(),
            }),
            new Date(),
          ],
        );
      } catch (logError) {
        this.logger.error('Failed to log bulk message operation:', logError);
      }

      // Return bulk response
      return {
        success: overallSuccess,
        message: overallSuccess
          ? `All ${successfulCount} scheduled messages created successfully`
          : `${successfulCount} scheduled messages created successfully, ${failedCount} failed`,
        total_processed: createBulkDto.reservation_ids.length,
        successful_count: successfulCount,
        failed_count: failedCount,
        results,
        failed_reservation_ids:
          failedReservationIds.length > 0 ? failedReservationIds : undefined,
      };
    } catch (error) {
      this.logger.error('Error in bulk scheduled message creation', {
        error: error.message,
        requestBody: createBulkDto,
      });

      if (error instanceof HttpException) {
        throw error;
      }

      throw new HttpException(
        {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Failed to create bulk scheduled messages',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async createFlowBulk(
    flowDto: FlowBulkRequestDto,
  ): Promise<FlowBulkResponseDto> {
    try {
      this.logger.log('Starting flow bulk pipeline', {
        delivery_mode: flowDto.delivery_mode,
        reservation_count: flowDto.reservation_ids?.length ?? 0,
      });

      // Step 1: Create message template
      const messageTemplate = await this.messageTemplatesService.create(
        flowDto.message_template,
      );

      this.logger.log('Message template created for flow bulk pipeline', {
        template_id: messageTemplate.id,
        template_name: messageTemplate.template_name,
      });

      const autoMessageProvided =
        !!flowDto.auto_message &&
        Object.values(flowDto.auto_message).some((value) => {
          if (value === undefined || value === null) {
            return false;
          }

          if (typeof value === 'string') {
            return value.trim().length > 0;
          }

          if (Array.isArray(value)) {
            return value.length > 0;
          }

          if (typeof value === 'object') {
            return Object.keys(value).length > 0;
          }

          return true;
        });

      if (
        flowDto.delivery_mode === FlowDeliveryMode.PIVOT &&
        flowDto.send_time &&
        flowDto.send_time.trim().length > 0
      ) {
        throw new HttpException(
          {
            statusCode: HttpStatus.BAD_REQUEST,
            message:
              'send_time must not be provided when delivery_mode is pivot',
            error: 'SEND_TIME_NOT_ALLOWED_FOR_PIVOT',
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      if (
        flowDto.delivery_mode === FlowDeliveryMode.IMMEDIATE &&
        flowDto.send_time &&
        flowDto.send_time.trim().length > 0
      ) {
        throw new HttpException(
          {
            statusCode: HttpStatus.BAD_REQUEST,
            message:
              'send_time must not be provided when delivery_mode is immediate',
            error: 'SEND_TIME_NOT_ALLOWED_FOR_IMMEDIATE',
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      if (
        flowDto.delivery_mode === FlowDeliveryMode.SCHEDULED &&
        (!flowDto.send_time || flowDto.send_time.trim().length === 0)
      ) {
        throw new HttpException(
          {
            statusCode: HttpStatus.BAD_REQUEST,
            message: 'send_time is required when delivery_mode is scheduled',
            error: 'SEND_TIME_REQUIRED_FOR_SCHEDULED',
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      if (
        (flowDto.delivery_mode === FlowDeliveryMode.IMMEDIATE ||
          flowDto.delivery_mode === FlowDeliveryMode.SCHEDULED) &&
        autoMessageProvided
      ) {
        throw new HttpException(
          {
            statusCode: HttpStatus.BAD_REQUEST,
            message:
              'auto_message must not be provided when delivery_mode is immediate or scheduled',
            error: 'AUTO_MESSAGE_NOT_ALLOWED',
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      // Step 2: Optionally create auto message (pivot mode)
      let autoMessage: { id: number } | null = null;

      if (flowDto.delivery_mode === FlowDeliveryMode.PIVOT) {
        if (!flowDto.auto_message) {
          throw new HttpException(
            {
              statusCode: HttpStatus.BAD_REQUEST,
              message:
                'auto_message payload is required when delivery_mode is pivot',
              error: 'AUTO_MESSAGE_REQUIRED',
            },
            HttpStatus.BAD_REQUEST,
          );
        }

        const reservationDetailsMap = await this.getReservationDetails(
          flowDto.reservation_ids,
        );

        const multiunitIdsFromReservations = Array.from(
          new Set(
            flowDto.reservation_ids
              .map((id) =>
                reservationDetailsMap.get(id)?.multiunit_id
                  ? String(reservationDetailsMap.get(id)?.multiunit_id).trim()
                  : null,
              )
              .filter((id): id is string => id !== null && id.length > 0),
          ),
        );

        const multiunitFromReservations =
          multiunitIdsFromReservations.join(',');

        const multiunitFallback =
          multiunitFromReservations ||
          (messageTemplate.multiunit_ids
            ? String(messageTemplate.multiunit_ids).trim()
            : '');

        if (!multiunitFallback || multiunitFallback.trim().length === 0) {
          throw new HttpException(
            {
              statusCode: HttpStatus.BAD_REQUEST,
              message:
                'Unable to determine multiunit IDs from reservation_ids or message_template. Please ensure reservations belong to valid multiunits or provide multiunit_ids on the message template.',
              error: 'MISSING_MULTIUNIT_ID',
            },
            HttpStatus.BAD_REQUEST,
          );
        }

        const statusInput = flowDto.auto_message.status
          ? flowDto.auto_message.status.trim()
          : '';
        let resolvedStatus = 'On';

        if (statusInput.length > 0) {
          const normalizedStatus = statusInput.toLowerCase();
          if (normalizedStatus === 'on') {
            resolvedStatus = 'On';
          } else if (normalizedStatus === 'off') {
            resolvedStatus = 'Off';
          } else {
            throw new HttpException(
              {
                statusCode: HttpStatus.BAD_REQUEST,
                message: "auto_message.status must be either 'On' or 'Off'",
                error: 'INVALID_AUTO_MESSAGE_STATUS',
              },
              HttpStatus.BAD_REQUEST,
            );
          }
        }

        const autoMessagePayload: CreateAutoMessagesDto = {
          pivot_point: flowDto.auto_message.pivot_point,
          time_from_pivot: flowDto.auto_message.time_from_pivot,
          time_unit: flowDto.auto_message.time_unit,
          channels:
            flowDto.auto_message.channels &&
            flowDto.auto_message.channels.trim().length > 0
              ? flowDto.auto_message.channels.trim()
              : 'all',
          subject:
            flowDto.auto_message.subject ?? flowDto.message_template.subject,
          template_id: messageTemplate.id,
          multiunit_id: multiunitFallback,
          status: resolvedStatus,
          conditions: [
            {
              value: flowDto.reservation_ids.map((id) => String(id).trim()),
              operator: 'IN',
              field_name: 'reservation_id',
            },
          ],
          expiration:
            flowDto.auto_message.expiration === undefined
              ? null
              : flowDto.auto_message.expiration,
          building: flowDto.auto_message.building,
          template_name: flowDto.message_template.template_name,
          required_status: flowDto.auto_message.required_status || 'active',
        };

        this.logger.debug('Auto message payload resolved for pivot flow', {
          auto_message_payload: autoMessagePayload,
        });

        autoMessage = await this.autoMessagesService.create(autoMessagePayload);

        this.logger.log('Auto message created for flow bulk pipeline', {
          auto_message_id: autoMessage.id,
          template_id: messageTemplate.id,
        });
      }

      // Step 3: Schedule messages in bulk when applicable
      let bulkResult: CreateScheduledMessageBulkResponseDto | null = null;
      let computedImmediateSendTime: string | null = null;

      if (flowDto.delivery_mode !== FlowDeliveryMode.PIVOT) {
        const bulkDto: CreateScheduledMessageBulkDto = {
          reservation_ids: flowDto.reservation_ids,
          mtId: messageTemplate.id,
        };

        if (flowDto.delivery_mode === FlowDeliveryMode.SCHEDULED) {
          bulkDto.send_time = flowDto.send_time;
        } else if (flowDto.delivery_mode === FlowDeliveryMode.IMMEDIATE) {
          computedImmediateSendTime = new Date(Date.now() + 5000).toISOString();
          bulkDto.send_time = computedImmediateSendTime;
          this.logger.log('Computed send_time for immediate delivery mode', {
            send_time: computedImmediateSendTime,
          });
        }

        if (autoMessage?.id) {
          bulkDto.tempId = autoMessage.id;
        }

        bulkResult = await this.createBulk(bulkDto);

        this.logger.log('Completed flow bulk pipeline with scheduling', {
          delivery_mode: flowDto.delivery_mode,
          template_id: messageTemplate.id,
          auto_message_id: autoMessage?.id ?? null,
          successful_count: bulkResult.successful_count,
          failed_count: bulkResult.failed_count,
        });
      } else {
        this.logger.log('Completed pivot flow bulk pipeline (no scheduling)', {
          delivery_mode: flowDto.delivery_mode,
          template_id: messageTemplate.id,
          auto_message_id: autoMessage?.id ?? null,
        });
      }

      const resolvedSendTime =
        flowDto.delivery_mode === FlowDeliveryMode.PIVOT
          ? null
          : (bulkResult?.results?.find((result) => result.send_time)
              ?.send_time ??
            (flowDto.delivery_mode === FlowDeliveryMode.SCHEDULED
              ? (flowDto.send_time ?? null)
              : computedImmediateSendTime));

      const success =
        flowDto.delivery_mode === FlowDeliveryMode.PIVOT
          ? true
          : Boolean(bulkResult?.success);

      return {
        success,
        delivery_mode: flowDto.delivery_mode,
        message_template_id: messageTemplate.id,
        auto_message_id: autoMessage?.id ?? undefined,
        send_time: resolvedSendTime,
        scheduled_messages: bulkResult ?? undefined,
      };
    } catch (error) {
      this.logger.error('Error executing flow bulk pipeline', {
        error: error.message,
        delivery_mode: flowDto.delivery_mode,
      });

      if (error instanceof HttpException) {
        throw error;
      }

      if (error.response) {
        const statusCode =
          error.response.status || HttpStatus.INTERNAL_SERVER_ERROR;
        throw new HttpException(
          {
            statusCode,
            message:
              error.response.data?.message ||
              'Failed to execute flow bulk pipeline',
            error: error.response.data || 'FLOW_BULK_ERROR',
          },
          statusCode,
        );
      }

      throw new HttpException(
        {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Failed to execute flow bulk pipeline',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async stop(
    stopDto: StopScheduledMessageDto,
  ): Promise<StopScheduledMessageResponseDto> {
    try {
      const reason = stopDto.reason || 'Stopped by API';

      this.logger.log('Stopping scheduled message execution(s) via AWS API', {
        stopDto,
        reason,
      });

      // Validate that at least one identification method is provided
      const hasExecutionArn =
        stopDto.execution_arn && stopDto.execution_arn.trim();
      const hasNamePattern =
        stopDto.name_pattern && stopDto.name_pattern.trim();
      const hasMtId = stopDto.mtId !== undefined && stopDto.mtId !== null;
      const hasTempId = stopDto.tempId !== undefined && stopDto.tempId !== null;

      if (!hasExecutionArn && !hasNamePattern && !hasMtId && !hasTempId) {
        throw new HttpException(
          {
            statusCode: HttpStatus.BAD_REQUEST,
            message:
              'At least one identification method must be provided: execution_arn, name_pattern, mtId, or tempId',
            error: 'MISSING_IDENTIFICATION',
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      // Validate execution ARN format if provided
      if (
        hasExecutionArn &&
        !stopDto.execution_arn.startsWith('arn:aws:states:')
      ) {
        throw new HttpException(
          {
            statusCode: HttpStatus.BAD_REQUEST,
            message: 'Invalid execution ARN format',
            error: 'INVALID_EXECUTION_ARN',
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      // If execution_arn is provided, stop that specific execution
      if (hasExecutionArn) {
        return await this.stopSpecificExecution(stopDto.execution_arn, reason);
      }

      // Otherwise, find and stop matching executions
      return await this.stopMatchingExecutions(stopDto, reason);
    } catch (error) {
      this.logger.error(
        'Error stopping scheduled message execution(s) via AWS API',
        {
          error: error.message,
          stopDto,
        },
      );

      if (error instanceof HttpException) {
        throw error;
      }

      if (error.response) {
        const statusCode =
          error.response.status || HttpStatus.INTERNAL_SERVER_ERROR;
        const errorMessage =
          error.response.data?.message ||
          'Failed to stop scheduled message execution(s)';

        throw new HttpException(
          {
            statusCode,
            message: errorMessage,
            error: error.response.data || 'AWS API Error',
          },
          statusCode,
        );
      }

      throw new HttpException(
        {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Failed to stop scheduled message execution(s)',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private async stopSpecificExecution(
    executionArn: string,
    reason: string,
  ): Promise<StopScheduledMessageResponseDto> {
    // Prepare request body for AWS API
    const requestBody = {
      execution_arn: executionArn,
      reason: reason,
    };

    // Send POST request to AWS Stop API
    const response = await firstValueFrom(
      this.httpService.post(this.AWS_STOP_API_URL, requestBody, {
        headers: {
          'x-api-key': this.AWS_API_KEY,
          'Content-Type': 'application/json',
        },
      }),
    );

    this.logger.log('Successfully stopped specific execution', {
      execution_arn: executionArn,
      response: response.data,
    });

    // Return success response
    return {
      success: true,
      message: 'Scheduled message execution stopped successfully',
      stopped_count: 1,
      stopped_executions: [executionArn],
      reason: reason,
    };
  }

  /**
   * Get message template preview by ID
   */
  async getMessageTemplatePreview(
    mtId: number,
  ): Promise<MessageTemplatePreviewDto> {
    const query = `
      SELECT 
        id,
        template_name,
        subject,
        message,
        send_as_sms,
        message_category,
        message_type,
        email_override
      FROM message_template
      WHERE id = ?
    `;

    const templates = await this.dataSource.query(query, [mtId]);

    if (!templates || templates.length === 0) {
      throw new NotFoundException(`Message template with ID ${mtId} not found`);
    }

    const template = templates[0];

    return {
      id: template.id,
      template_name: template.template_name,
      subject: template.subject,
      message: template.message,
      message_preview: template.message
        ? template.message.substring(0, 200) +
          (template.message.length > 200 ? '...' : '')
        : '',
      send_as_sms: template.send_as_sms,
      message_category: template.message_category,
      message_type: template.message_type,
      email_override: template.email_override,
    };
  }

  /**
   * Get all available message templates for filtering dropdown
   */
  async getAllMessageTemplatesForDropdown(): Promise<
    Array<{ id: number; template_name: string; subject: string }>
  > {
    const query = `
      SELECT 
        id,
        template_name,
        subject
      FROM message_template
      ORDER BY template_name ASC
    `;

    const templates = await this.dataSource.query(query);

    return templates.map((t: any) => ({
      id: t.id,
      template_name: t.template_name,
      subject: t.subject,
    }));
  }

  private async stopMatchingExecutions(
    stopDto: StopScheduledMessageDto,
    reason: string,
  ): Promise<StopScheduledMessageResponseDto> {
    // First, get all running executions
    const allExecutionsResponse = await firstValueFrom(
      this.httpService.get(this.AWS_API_URL, {
        params: {
          execution_arn: this.EXECUTION_ARN,
        },
        headers: {
          'x-api-key': this.AWS_API_KEY,
        },
      }),
    );

    const executions = allExecutionsResponse.data.executions as ExecutionDto[];
    const runningExecutions = executions.filter(
      (exec) => exec.status === 'RUNNING' || exec.status === 'PENDING_REDRIVE',
    );

    // Filter executions based on criteria
    let matchingExecutions = runningExecutions;

    if (stopDto.name_pattern) {
      matchingExecutions = matchingExecutions.filter((exec) =>
        exec.name.includes(stopDto.name_pattern),
      );
    }

    if (stopDto.mtId !== undefined) {
      matchingExecutions = matchingExecutions.filter((exec) =>
        exec.name.includes(`mtId${stopDto.mtId}`),
      );
    }

    if (stopDto.tempId !== undefined) {
      matchingExecutions = matchingExecutions.filter((exec) =>
        exec.name.includes(`tempId${stopDto.tempId}`),
      );
    }

    if (matchingExecutions.length === 0) {
      return {
        success: true,
        message: 'No matching running executions found to stop',
        stopped_count: 0,
        stopped_executions: [],
        reason: reason,
      };
    }

    // Stop all matching executions
    const stoppedExecutions: string[] = [];
    const errors: string[] = [];

    for (const execution of matchingExecutions) {
      try {
        const requestBody = {
          execution_arn: execution.executionArn,
          reason: reason,
        };

        await firstValueFrom(
          this.httpService.post(this.AWS_STOP_API_URL, requestBody, {
            headers: {
              'x-api-key': this.AWS_API_KEY,
              'Content-Type': 'application/json',
            },
          }),
        );

        stoppedExecutions.push(execution.executionArn);
        this.logger.log('Successfully stopped execution', {
          execution_arn: execution.executionArn,
          name: execution.name,
        });
      } catch (error) {
        const errorMsg = `Failed to stop ${execution.executionArn}: ${error.message}`;
        errors.push(errorMsg);
        this.logger.error('Error stopping individual execution', {
          execution_arn: execution.executionArn,
          error: error.message,
        });
      }
    }

    const successMessage =
      errors.length === 0
        ? `Successfully stopped ${stoppedExecutions.length} execution(s)`
        : `Stopped ${stoppedExecutions.length} execution(s), ${errors.length} failed`;

    return {
      success: stoppedExecutions.length > 0,
      message: successMessage,
      stopped_count: stoppedExecutions.length,
      stopped_executions: stoppedExecutions,
      reason: reason,
    };
  }

  async getReservations(
    query: GetGuestsQueryDto,
  ): Promise<GetGuestsResponseDto> {
    try {
      const {
        building,
        date,
        multiunit,
        include_checkout = false,
        include_checkin = false,
        page = 1,
        limit = 50,
      } = query;

      // Ensure boolean values (DTO transformation handles string to boolean conversion)
      const parseBoolean = (value: unknown): boolean => {
        if (value === true || value === false) return value;
        if (typeof value === 'number') return value !== 0;
        if (typeof value === 'string') {
          const v = value.trim().toLowerCase();
          if (v === 'true' || v === '1' || v === 'yes' || v === 'on')
            return true;
          if (
            v === 'false' ||
            v === '0' ||
            v === 'no' ||
            v === 'off' ||
            v === ''
          )
            return false;
        }
        return false;
      };

      const includeCheckout = parseBoolean(include_checkout);
      const includeCheckin = parseBoolean(include_checkin);

      this.logger.log('Fetching reservations with filters', {
        building,
        date,
        multiunit,
        include_checkout_raw: include_checkout,
        include_checkin_raw: include_checkin,
        include_checkout: includeCheckout,
        include_checkin: includeCheckin,
        page,
        limit,
        note: 'Date filter: reservations where date falls between check-in and check-out based on include flags.',
      });

      // Build WHERE conditions
      const whereConditions: string[] = [];
      const queryParams: any[] = [];

      // Building filter - support comma-separated building names
      if (building) {
        const buildingList = building
          .split(',')
          .map((b) => b.trim())
          .filter((b) => b.length > 0);

        if (buildingList.length === 1) {
          whereConditions.push('aa.building = ?');
          queryParams.push(buildingList[0]);
        } else if (buildingList.length > 1) {
          const placeholders = buildingList.map(() => '?').join(', ');
          whereConditions.push(`aa.building IN (${placeholders})`);
          queryParams.push(...buildingList);
        }
      }

      // Date filter - check if date falls between check-in and check-out dates
      // Use DATE() function to ensure we compare only the date part, not datetime
      // The flags control whether to EXCLUDE reservations where check-in/check-out equals the date:
      // - include_checkin=false excludes reservations checking in on the date
      // - include_checkout=false excludes reservations checking out on the date
      if (date) {
        // Start with base condition: reservation must include the date (date falls between check-in and check-out)
        const conditions: string[] = [
          'DATE(r.date_from) <= DATE(?)',
          'DATE(r.date_to) >= DATE(?)',
        ];

        // Add exclusion conditions: exclude if check-in equals date and include_checkin=false
        if (!includeCheckin) {
          conditions.push('DATE(r.date_from) != DATE(?)');
        }

        // Add exclusion conditions: exclude if check-out equals date and include_checkout=false
        if (!includeCheckout) {
          conditions.push('DATE(r.date_to) != DATE(?)');
        }

        whereConditions.push(`(${conditions.join(' AND ')})`);

        // Add date parameter for each placeholder in the conditions
        const numParams = conditions.length;
        for (let i = 0; i < numParams; i++) {
          queryParams.push(date);
        }

        this.logger.log(
          `Date filter - includeCheckin: ${includeCheckin}, includeCheckout: ${includeCheckout}, conditions: ${conditions.join(' AND ')}`,
        );
      }

      // Multiunit filter - support comma-separated multiunit IDs (search by listing_name or multiunit_id)
      if (multiunit) {
        const multiunitList = multiunit
          .split(',')
          .map((m) => m.trim())
          .filter((m) => m.length > 0);

        if (multiunitList.length === 1) {
          // Single multiunit: search by listing_name or multiunit_id
          whereConditions.push(
            '(ma.listing_name LIKE ? OR ma.multiunit_id = ?)',
          );
          queryParams.push(`%${multiunitList[0]}%`, multiunitList[0]);
        } else if (multiunitList.length > 1) {
          // Multiple multiunits: search by listing_name LIKE any OR multiunit_id IN
          const listingConditions = multiunitList.map(
            () => 'ma.listing_name LIKE ?',
          );
          const multiunitPlaceholders = multiunitList.map(() => '?').join(', ');
          whereConditions.push(
            `(${listingConditions.join(' OR ')} OR ma.multiunit_id IN (${multiunitPlaceholders}))`,
          );
          // Add listing_name LIKE params
          queryParams.push(...multiunitList.map((m) => `%${m}%`));
          // Add multiunit_id IN params
          queryParams.push(...multiunitList);
        }
      }

      // Default filter: only show active reservations
      whereConditions.push('r.reservation_status = ?');
      queryParams.push('active');

      // Apply default date filters only when no specific date filter is provided
      // If date filter is provided, we allow filtering for any date (past, present, or future)
      if (!date) {
        // Only show active reservations: checkout date > today, checkin date <= today
        whereConditions.push('r.date_to > CURDATE()');
        whereConditions.push('r.date_from <= CURDATE()');
      }

      const whereClause =
        whereConditions.length > 0
          ? `WHERE ${whereConditions.join(' AND ')}`
          : '';

      // Get total count
      const countQuery = `
        SELECT COUNT(DISTINCT r.reservation_id) as total
        FROM reservations r
        JOIN apartment_attributes aa ON aa.internal_name = r.property_id
        JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        ${whereClause}
      `;
      const countResult = await this.dataSource.query(countQuery, queryParams);
      const total = countResult[0].total;

      // Main query with pagination
      const offset = (page - 1) * limit;
      const mainQuery = `
        SELECT DISTINCT
          r.name,
          r.sur_name,
          r.email,
          r.phone,
          r.reservation_id,
          r.date_from,
          r.date_to,
          aa.building,
          aa.internal_name,
          r.reservation_status,
          ma.listing_name,
          ma.multiunit_id
        FROM reservations r
        JOIN apartment_attributes aa ON aa.internal_name = r.property_id
        JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        ${whereClause}
        ORDER BY r.date_from DESC, r.name ASC
        LIMIT ?, ?
      `;

      const reservations = await this.dataSource.query(mainQuery, [
        ...queryParams,
        Number(offset),
        Number(limit),
      ]);

      // Transform results
      const transformedReservations: GuestDto[] = reservations.map(
        (reservation) => ({
          name: reservation.name || '',
          surname: reservation.sur_name || '',
          email: reservation.email || '',
          phone: reservation.phone || '',
          reservation_id: reservation.reservation_id,
          date_from: reservation.date_from,
          date_to: reservation.date_to,
          building: reservation.building,
          internal_name: reservation.internal_name,
          reservation_status: reservation.reservation_status,
          is_primary_guest: true, // All reservations are primary
          is_remote_leased_by: false, // Not available in reservations table
          is_city_fitness_guest: false, // Not available in reservations table
          listing_name: reservation.listing_name || '',
          multiunit_id: reservation.multiunit_id || '',
        }),
      );

      // Calculate pagination
      const totalPages = Math.ceil(total / limit);
      const hasNext = page < totalPages;
      const hasPrev = page > 1;

      return {
        data: transformedReservations,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total: Number(total),
          totalPages: Number(totalPages),
          hasNext: Boolean(hasNext),
          hasPrev: Boolean(hasPrev),
        },
        total: Number(total),
        filter_summary: {
          building,
          date,
          multiunit,
          include_checkout: includeCheckout,
          include_checkin: includeCheckin,
          reservation_status: 'active', // Always filtered to active
        },
      };
    } catch (error) {
      this.logger.error('Error fetching reservations', {
        error: error.message,
        query,
      });

      throw new HttpException(
        {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Failed to fetch reservations',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
