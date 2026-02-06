import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Listing } from '../../pms/schemas/listing.schema';
import {
  CompetitorListing,
  CompetitorListingDocument,
} from '../../pms/schemas/competitor-listing.schema';
// import { ListingCopy } from './schemas/listing-copy.schema';
import * as moment from 'moment';
import { scrapeAirbnbListings, ScrapedListing } from './airbnb.scraper';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  ScrapeRequest,
  ScrapeRequestDocument,
  ScrapeRequestStatus,
  ScrapeRequestTrigger,
} from '../schemas/scrape-request.schema';
import {
  ScraperException,
  ScraperExceptionDocument,
  ScraperExceptionSource,
} from '../schemas/scraper-exception.schema';
import { logException, extractUrl } from '../utils/common';
import {
  RankHistory,
  RankHistoryDocument,
} from '../../pms/schemas/rank-history.schema';

const chunkSize = 1;
const source = 'airbnb';
const MAX_GUESTS = 16;
const MAX_BEDROOMS = 8;
const URL_TYPES = {
  BASE: 'base',
  WEEKEND: 'weekend',
  WEEKDAYS: 'weekdays',
  FLEXIBLE: 'flexible',
  LOOSE_FILTERS: 'loose_filters',
};

interface ListingDocument extends Listing {
  _id: string;
}

@Injectable()
export class AirbnbService {
  constructor(
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    @InjectModel(ScrapeRequest.name, 'listings')
    private scrapeRequestModel: Model<ScrapeRequestDocument>,
    @InjectModel(ScraperException.name, 'listings')
    private scraperExceptionModel: Model<ScraperExceptionDocument>,
    @InjectModel(CompetitorListing.name, 'listings')
    private competitorListingModel: Model<CompetitorListingDocument>,
    @InjectModel(RankHistory.name, 'listings')
    private rankHistoryModel: Model<RankHistoryDocument>,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleCron() {
    console.log('Starting daily scrape job...');
    try {
      const request = await this.createScrapeRequest(
        [],
        ScrapeRequestTrigger.CRON,
      );
      this.startScraping(request._id.toString(), [], ScrapeRequestTrigger.CRON);
    } catch (error) {
      await logException(
        error,
        ScraperExceptionSource.SCRAPE_REQUEST,
        {
          trigger: ScrapeRequestTrigger.CRON,
        },
        this.scraperExceptionModel,
      );
      throw error;
    }
  }

  async constructFilterUrls(property: ListingDocument): Promise<string[]> {
    const urlParts = [];
    const urlFilters = [];
    if (property.propertyType === 'entire_home')
      urlFilters.push(
        'room_types[]=Entire home/apt',
        'selected_filter_order[]=room_types:Entire home/apt',
      );
    if (property.propertyType === 'apartment')
      urlFilters.push(
        'room_types[]=Entire home/apt',
        'selected_filter_order[]=room_types:Entire home/apt',
      );
    if (property.propertyType === 'private_room')
      urlFilters.push(
        'room_types[]=Private room',
        'selected_filter_order[]=room_types:Private room',
      );

    // ****** Type filters - DONT REMOVE *********
    // if (property.propertyType === 'entire_home') urlFilters.push('l2_property_type_ids[]=1', 'selected_filter_order[]=l2_property_type_ids:1', 'room_types[]=Entire home/apt', 'selected_filter_order[]=room_types:Entire home/apt');
    // if (property.propertyType === 'apartment') urlFilters.push('l2_property_type_ids[]=3', 'selected_filter_order[]=l2_property_type_ids:3', 'room_types[]=Entire home/apt', 'selected_filter_order[]=room_types:Entire home/apt');
    // if (property.propertyType === "private_room") urlFilters.push('room_types[]=Private room', 'selected_filter_order[]=room_types:Private room');
    if (property.bedrooms)
      urlFilters.push(
        `min_bedrooms=${Math.min(property.bedrooms, MAX_BEDROOMS)}`,
        `selected_filter_order[]=min_bedrooms:${Math.min(property.bedrooms, MAX_BEDROOMS)}`,
      );
    if (property.maxGuests)
      urlFilters.push(`adults=${Math.min(property.maxGuests, MAX_GUESTS)}`);

    if (property.address?.city)
      urlParts.push(property.address.city.replaceAll(' ', '-'));
    if (property.address?.state)
      urlParts.push(encodeURIComponent(property.address.state));
    // if (property.address?.country) urlParts.push(encodeURIComponent(property.address.country));selected_filter_order[]=l2_property_type_ids:1

    let url = `https://www.airbnb.com/s/${urlParts.join('--')}--United-States/homes?`;

    // Add room type as a query parameter if it exists
    if (urlFilters.length > 0)
      url += urlFilters
        .map(
          (x) =>
            encodeURIComponent(x.split('=')?.[0]) +
            '=' +
            encodeURIComponent(x.split('=')?.[1]),
        )
        .join('&');

    let weekendUrl: string | undefined;
    let weekDayUrl: string | undefined;
    const formatDate = (date: Date) => moment(date).format('YYYY-MM-DD');

    const today = new Date();
    const now = moment(today);

    // Find next available weekend (Friday to Sunday)
    const nextFriday = now.clone().day(5); // Next Friday
    if (nextFriday.isBefore(now)) {
      nextFriday.add(1, 'week'); // If Friday already passed this week
    }

    const weekendStart = nextFriday.toDate();
    const weekendEnd = nextFriday.clone().add(2, 'days').toDate(); // 2 night stay (Fri-Sun)

    // Find next available weekday (Monday to Wednesday)
    const nextMonday = nextFriday.clone().add(3, 'days'); // Following Monday
    const weekdayEnd = nextMonday.clone().add(2, 'days').toDate(); // 2 night stay (Mon-Wed)

    // Generate URLs
    weekendUrl = `${url}&check_in=${formatDate(weekendStart)}&check_out=${formatDate(weekendEnd)}`;
    weekDayUrl = `${url}&check_in=${formatDate(nextMonday.toDate())}&check_out=${formatDate(weekdayEnd)}`;

    // Fallback: If we're near end of month, ensure dates are valid
    if (weekendEnd.getMonth() !== weekendStart.getMonth()) {
      weekendUrl = undefined; // Skip if crosses month boundary
    }
    if (weekdayEnd.getMonth() !== nextMonday.month()) {
      weekDayUrl = undefined;
    }

    // Add Flexible Search URL
    const flexibleUrl = `${url}&date_picker_type=flexible_dates&flexible_trip_lengths%5B%5D=one_month`;

    // Create Base Loose Filters URL with reduced bedrooms and adults values
    let looseFilters = [...urlFilters]; // Clone the original filters

    // Replace the min_bedrooms filter with a looser value (70% of original)
    if (property.bedrooms) {
      const looseBedroomValue = Math.max(
        1,
        Math.floor(property.bedrooms * 0.7),
      );
      looseFilters = looseFilters.filter(
        (filter) => !filter.startsWith('min_bedrooms='),
      );
      looseFilters.push(
        `min_bedrooms=${looseBedroomValue}`,
        `selected_filter_order[]=min_bedrooms:${looseBedroomValue}`,
      );
    }

    // Replace the adults filter with a looser value (70% of original)
    if (property.maxGuests) {
      const looseGuestValue = Math.max(1, Math.floor(property.maxGuests * 0.7));
      looseFilters = looseFilters.filter(
        (filter) => !filter.startsWith('adults='),
      );
      looseFilters.push(`adults=${looseGuestValue}`);
    }

    let looseFiltersUrl = `https://www.airbnb.com/s/${urlParts.join('--')}--United-States/homes?`;
    if (looseFilters.length > 0) {
      looseFiltersUrl += looseFilters
        .map(
          (x) =>
            encodeURIComponent(x.split('=')?.[0]) +
            '=' +
            encodeURIComponent(x.split('=')?.[1]),
        )
        .join('&');
    }

    return [url, weekendUrl, weekDayUrl, flexibleUrl, looseFiltersUrl].filter(
      (x) => x,
    );
  }

  async scraperDriver(property: ListingDocument): Promise<boolean> {
    const propertyUrl = extractUrl(property, source);
    const urls = await this.constructFilterUrls(property);

    // Save the URLs to the listing
    this.saveScrapeSearchFilterUrls(urls, property);

    let foundRank = false;

    for (let i = 0; i < urls.length; i++) {
      const initialUrl = urls[i];
      let currentUrl = initialUrl;

      // Scrape through up to 15 pages
      for (let page = 1; page <= 15; page++) {
        console.log(
          `***** Scraping page ${page} for property ${propertyUrl} from URL type: ${i === 0 ? 'BASE' : i === 1 ? 'WEEKEND' : i === 2 ? 'WEEKDAYS' : i === 3 ? 'FLEXIBLE' : 'LOOSE_FILTERS'} ********`,
        );

        const result = await scrapeAirbnbListings(
          currentUrl,
          this.scraperExceptionModel,
        );

        if (!result || !Array.isArray(result) || result.length === 0) {
          console.log(
            `No results found on page ${page}, stopping pagination for this URL type`,
          );
          break;
        }

        const listings = result.map((x: ScrapedListing) => ({
          listingUrl: x.listingUrl?.split('?')?.[0] || '',
          rank: x?.rank + 18 * (page - 1) || 0,
          page,
          price: x.price,
          priceString: x.priceString,
          createdAt: moment().toDate(),
        }));

        // Save all listings as competitors - for 1st page only of the BASE URL
        if (page == 1 && i === 0) {
          await Promise.all(
            listings.map(async (listing) => {
              if (!listing.listingUrl || listing.listingUrl === propertyUrl)
                return;

              try {
                const existingCompetitor =
                  await this.competitorListingModel.findOne({
                    listingUrl: listing.listingUrl,
                    targetListingUrl: propertyUrl,
                  });

                if (existingCompetitor) {
                  // Increment score and add new history entry for recurring competitor
                  await this.competitorListingModel.findByIdAndUpdate(
                    existingCompetitor._id,
                    {
                      $inc: { score: 1 },
                      $push: {
                        history: {
                          rank: listing.rank,
                          page: listing.page,
                          price: listing.price,
                          createdAt: listing.createdAt,
                        },
                      },
                    },
                  );
                } else {
                  // Create new competitor listing with initial history entry
                  await this.competitorListingModel.create({
                    listingUrl: listing.listingUrl,
                    targetListingUrl: propertyUrl,
                    history: [
                      {
                        rank: listing.rank,
                        page: listing.page,
                        price: listing.price,
                        createdAt: listing.createdAt,
                      },
                    ],
                  });
                }
              } catch (error) {
                await logException(
                  error,
                  ScraperExceptionSource.AIRBNB,
                  {
                    propertyId: property._id,
                    listingUrl: listing.listingUrl,
                    targetListingUrl: propertyUrl,
                    operation: 'save_competitor',
                  },
                  this.scraperExceptionModel,
                );
              }
            }),
          );
        }

        // Check if target property was found
        if (
          propertyUrl &&
          listings.map((x) => x.listingUrl).includes(propertyUrl)
        ) {
          try {
            // Get the URL type based on index in the urls array
            let urlType;
            switch (i) {
              case 0:
                urlType = URL_TYPES.BASE;
                break;
              case 1:
                urlType = URL_TYPES.WEEKEND;
                break;
              case 2:
                urlType = URL_TYPES.WEEKDAYS;
                break;
              case 3:
                urlType = URL_TYPES.FLEXIBLE;
                break;
              case 4:
                urlType = URL_TYPES.LOOSE_FILTERS;
                break;
              default:
                urlType = URL_TYPES.BASE;
            }

            // Find the listing that matches the property URL
            const matchingListing = listings.find(
              (x) => x.listingUrl === propertyUrl,
            ) as ScrapedListing;

            await this.updateRankHistory(matchingListing, urlType);
            foundRank = true;
            break; // Break out of the inner loop after finding the rank for this URL type
          } catch (error) {
            await logException(
              error,
              ScraperExceptionSource.AIRBNB,
              {
                propertyId: property._id,
                propertyUrl,
                operation: 'update_rank_history',
              },
              this.scraperExceptionModel,
            );
          }
        }

        // Update the URL for the next page
        currentUrl = result?.[0]?.nextPage;
        if (!currentUrl) {
          console.log(
            `No next page URL found, stopping pagination for this URL type`,
          );
          break;
        }
      }
    }

    return foundRank; // Return true if a rank was found for any URL type
  }

  async scrapeAndStore(
    urls: string[],
    trigger: ScrapeRequestTrigger = ScrapeRequestTrigger.API,
  ): Promise<any> {
    try {
      // Create a new scrape request
      const scrapeRequest = await this.createScrapeRequest(urls, trigger);

      // Start the scraping process in the background
      this.startScraping(scrapeRequest._id.toString(), urls, trigger);

      // Immediately return the scrape request details
      return {
        requestId: scrapeRequest._id,
        status: scrapeRequest.status,
        trigger: scrapeRequest.trigger,
        startTime: scrapeRequest.startTime,
        message: 'Scraping process started in background',
      };
    } catch (error) {
      await logException(
        error,
        ScraperExceptionSource.SCRAPE_REQUEST,
        {
          urls,
          trigger,
        },
        this.scraperExceptionModel,
      );
      throw error;
    }
  }

  private async createScrapeRequest(
    urls: string[],
    trigger: ScrapeRequestTrigger,
  ): Promise<ScrapeRequestDocument> {
    return await this.scrapeRequestModel.create({
      status: ScrapeRequestStatus.PENDING,
      trigger,
      startTime: new Date(),
      requestedUrls: urls,
    });
  }

  async saveScrapeSearchFilterUrls(
    urls: string[],
    property: ListingDocument,
  ): Promise<void> {
    if (!property.externalListingId) {
      throw new Error('Property must have an externalListingId');
    }

    const [baseUrl, weekendUrl, weekdayUrl, flexibleUrl, looseFiltersUrl] =
      urls;

    await this.listingModel.findOneAndUpdate(
      { externalListingId: property.externalListingId },
      {
        $set: {
          scrapeSearchFilterUrls: {
            airbnb: baseUrl || undefined,
            airbnbWeekend: weekendUrl || undefined,
            airbnbWeekdays: weekdayUrl || undefined,
            airbnbFlexible: flexibleUrl || undefined,
            airbnbLooseFilters: looseFiltersUrl || undefined,
          },
        },
      },
      { new: true },
    );
  }

  private async startScraping(
    requestId: string,
    urls: string[],
    trigger: ScrapeRequestTrigger,
  ): Promise<void> {
    const scrapeRequest = await this.scrapeRequestModel.findById(requestId);
    if (!scrapeRequest) return;

    try {
      // Update status to in progress
      scrapeRequest.status = ScrapeRequestStatus.IN_PROGRESS;
      await scrapeRequest.save();

      // Fetch existing listings
      const where: any = {
        isScrapeEnable: true,
        typeOfUnit: {
          // Moved outside of $elemMatch
          $ne: 'MTL_CHILD',
        },
      };
      if (urls.length > 0) {
        where['externalListingUrls'] = {
          $elemMatch: {
            source: source,
            url: { $in: urls },
          },
        };
      }
      const existingListings = await this.listingModel.find(where).exec();
      const properties = existingListings.filter((x) => extractUrl(x, source));

      // Store all requested URLs (either provided URLs or all enabled listings)
      const requestedUrls =
        urls.length > 0
          ? urls
          : properties.map((p) => extractUrl(p, source)).filter((url) => url);

      // Update the scrape request with all requested URLs
      await this.scrapeRequestModel.findByIdAndUpdate(requestId, {
        requestedUrls: requestedUrls,
      });

      // Split properties into chunks
      const propertyChunks = Array.from(
        { length: Math.ceil(properties.length / chunkSize) },
        (_, i) => properties.slice(i * chunkSize, (i + 1) * chunkSize),
      );

      // Process each chunk
      let count = 1;
      const scrapedUrls: string[] = [];
      const foundRanks: { [key: string]: { [urlType: string]: boolean } } = {};

      for (const chunk of propertyChunks) {
        console.log('\n');
        console.log(`scraped: ${count} / ${properties.length} properties`);

        try {
          // Update rankSyncedAt for each listing in the chunk before scraping
          await Promise.all(
            chunk.map((property) =>
              this.listingModel
                .findByIdAndUpdate(property._id, {
                  $set: { rankSyncedAt: new Date() },
                })
                .catch(async (error) => {
                  await logException(
                    error,
                    ScraperExceptionSource.AIRBNB,
                    {
                      propertyId: property._id,
                      operation: 'update_rank_synced_at',
                    },
                    this.scraperExceptionModel,
                  );
                }),
            ),
          );

          await Promise.all(
            chunk.map(async (property) => {
              try {
                const rankFound = await this.scraperDriver(property);
                const propertyUrl = extractUrl(property, source);
                if (rankFound && propertyUrl) {
                  if (!foundRanks[propertyUrl]) {
                    foundRanks[propertyUrl] = {};
                  }
                  // At this point, we know a rank was found, but we don't know for which URL type
                  // So we mark all URL types as potentially found
                  foundRanks[propertyUrl][URL_TYPES.BASE] = true;
                  scrapedUrls.push(propertyUrl);
                }
              } catch (error) {
                await logException(
                  error,
                  ScraperExceptionSource.AIRBNB,
                  {
                    propertyId: property._id,
                    propertyUrl: extractUrl(property, source),
                    requestId,
                  },
                  this.scraperExceptionModel,
                );
              }
            }),
          );
        } catch (error) {
          await logException(
            error,
            ScraperExceptionSource.AIRBNB,
            {
              chunk: chunk.map((p) => p._id),
              count,
              requestId,
            },
            this.scraperExceptionModel,
          );
        }
        count++;
      }

      // Update scrape request with success status and only URLs where rank was found
      scrapeRequest.status = ScrapeRequestStatus.FINISHED;
      scrapeRequest.finishTime = new Date();
      scrapeRequest.scrapedUrls = scrapedUrls;
      await scrapeRequest.save();
    } catch (error) {
      await logException(
        error,
        ScraperExceptionSource.SCRAPE_REQUEST,
        {
          requestId,
          trigger,
        },
        this.scraperExceptionModel,
      );

      // Update scrape request with error status
      scrapeRequest.status = ScrapeRequestStatus.FAILED;
      scrapeRequest.finishTime = new Date();
      scrapeRequest.error = error.message;
      await scrapeRequest.save();
    }
  }

  private async updateRankHistory(
    propertyRank: ScrapedListing,
    scrapeUrl: string,
  ): Promise<void> {
    if (!propertyRank?.listingUrl) return;

    try {
      const listings = await this.listingModel.find({
        externalListingUrls: {
          $elemMatch: {
            source: source,
            url: propertyRank.listingUrl,
          },
        },
        typeOfUnit: {
          $ne: 'MTL_CHILD',
        },
      });

      if (!listings) return;

      for (const listing of listings) {
        // Create new rank history record
        await this.rankHistoryModel.create({
          externalListingId: listing.externalListingId,
          rank: propertyRank.rank,
          page: propertyRank.page,
          price: propertyRank.price,
          url: scrapeUrl,
          priceString: propertyRank.priceString || 'N/A',
        });

        // Update listing's rankSyncedAt
        await this.listingModel.findByIdAndUpdate(listing._id, {
          rankSyncedAt: new Date(),
        });
      }
    } catch (error) {
      console.error('Error updating rank history:', error);
      throw error;
    }
  }

  async findScrapeRequestById(
    requestId: string,
  ): Promise<ScrapeRequest | null> {
    return this.scrapeRequestModel.findById(requestId).exec();
  }

  async findScrapeRequests(
    status?: string,
    page: number = 1,
    limit: number = 10,
  ) {
    const query = status ? { status } : {};
    const skip = (page - 1) * limit;

    const [requests, total] = await Promise.all([
      this.scrapeRequestModel
        .find(query)
        .sort({ startTime: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.scrapeRequestModel.countDocuments(query).exec(),
    ]);

    return {
      data: requests,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
