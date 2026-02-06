import { Model } from 'mongoose';
import {
  ScraperException,
  ScraperExceptionDocument,
  ScraperExceptionSource,
} from '../schemas/scraper-exception.schema';
import { Listing } from '../../pms/schemas/listing.schema';

export async function logException(
  error: Error,
  source: ScraperExceptionSource,
  metadata: Record<string, any> = {},
  scraperExceptionModel: Model<ScraperExceptionDocument>,
): Promise<void> {
  try {
    await scraperExceptionModel.create({
      source,
      message: error.message,
      stack: error.stack,
      metadata,
      timestamp: new Date(),
      requestId: metadata.requestId,
    });
  } catch (logError) {
    console.error('Failed to log scraper exception:', logError);
  }
}

export function extractUrl(property: Listing, source: string): string {
  return property.externalListingUrls?.find((x) => x.source === source)?.url;
}
