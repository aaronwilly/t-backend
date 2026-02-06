import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

export interface ExternalPriceRequest {
  multiunit_id: string | number;
  start_date: string;
  end_date: string;
}

export interface ExternalPriceQuoteRequest {
  multiunit_id: string | number;
  new_start_date: string;
  new_end_date: string;
  original_start_date: string;
  original_end_date: string;
}

export interface ExternalPriceResponse {
  reapplied_total?: number;
  price_discounted?: number;
  error?: string;
  message?: string;
}

@Injectable()
export class ExternalPricingApiService {
  private readonly logger = new Logger(ExternalPricingApiService.name);
  private readonly baseUrl =
    'http://pricing-api-alb-334785694.us-east-1.elb.amazonaws.com';

  constructor(private readonly httpService: HttpService) {}

  /**
   * Get discounted price for a simple reservation (creation)
   * Equivalent to get_price_discounted endpoint
   */
  async getDiscountedPrice(
    multiunitId: string | number,
    startDate: string,
    endDate: string,
  ): Promise<number> {
    try {
      const payload: ExternalPriceRequest = {
        multiunit_id: multiunitId,
        start_date: startDate,
        end_date: endDate,
      };

      this.logger.debug(
        `Getting discounted price for multiunit ${multiunitId} from ${startDate} to ${endDate}`,
      );

      const response = await firstValueFrom(
        this.httpService.post<ExternalPriceResponse>(
          `${this.baseUrl}/get_price_discounted`,
          payload,
          {
            timeout: 10000, // 10 second timeout
            headers: {
              'Content-Type': 'application/json',
            },
          },
        ),
      );

      if (response.data.error) {
        throw new Error(`External API error: ${response.data.error}`);
      }
      console.log('response.data', response.data);
      const price = response.data.price_discounted ?? 0;

      this.logger.debug(
        `External pricing API returned price: ${price} for multiunit ${multiunitId}`,
      );

      return Number(price);
    } catch (error) {
      this.logger.error(
        `Failed to get discounted price from external API: ${error.message}`,
        error.stack,
      );

      // Re-throw with more context
      throw new HttpException(
        `Failed to get pricing from external API: ${error.message}`,
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  /**
   * Get quote price for modifications/extensions
   * Equivalent to get_quote endpoint
   */
  async getQuotePrice(
    multiunitId: string | number,
    newStartDate: string,
    newEndDate: string,
    originalStartDate: string,
    originalEndDate: string,
  ): Promise<number> {
    try {
      const payload: ExternalPriceQuoteRequest = {
        multiunit_id: multiunitId,
        new_start_date: newStartDate,
        new_end_date: newEndDate,
        original_start_date: originalStartDate,
        original_end_date: originalEndDate,
      };

      this.logger.debug(
        `Getting quote price for multiunit ${multiunitId}: ${originalStartDate}-${originalEndDate} -> ${newStartDate}-${newEndDate}`,
      );

      const response = await firstValueFrom(
        this.httpService.post<ExternalPriceResponse>(
          `${this.baseUrl}/get_quote`,
          payload,
          {
            timeout: 10000, // 10 second timeout
            headers: {
              'Content-Type': 'application/json',
            },
          },
        ),
      );

      if (response.data.error) {
        throw new Error(`External API error: ${response.data.error}`);
      }
      console.log('response.data', response.data);
      const price = response.data.reapplied_total ?? 0;

      this.logger.debug(
        `External pricing API returned quote price: ${price} for multiunit ${multiunitId}`,
      );

      return Number(price);
    } catch (error) {
      this.logger.error(
        `Failed to get quote price from external API: ${error.message}`,
        error.stack,
      );

      // Re-throw with more context
      throw new HttpException(
        `Failed to get quote pricing from external API: ${error.message}`,
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  /**
   * Helper method to calculate length of stay from date strings
   */
  private calculateLengthOfStay(startDate: string, endDate: string): number {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diffTime = Math.abs(end.getTime() - start.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  }

  /**
   * DEPRECATED: Use getQuotePrice() instead for modifications/extensions
   * This method is kept for compatibility but should not be used
   */
  async getExtensionPrice(
    multiunitId: string | number,
    extensionStartDate: string,
    extensionEndDate: string,
    originalStartDate: string,
    originalEndDate: string,
  ): Promise<number> {
    this.logger.warn(
      'getExtensionPrice is deprecated. Use getQuotePrice() instead for modifications/extensions.',
    );

    // Redirect to the proper get_quote endpoint
    return this.getQuotePrice(
      multiunitId,
      extensionStartDate,
      extensionEndDate,
      originalStartDate,
      originalEndDate,
    );
  }
}
