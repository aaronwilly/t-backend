import { chromium } from 'playwright';
import * as dotenv from 'dotenv';
import { getRandomUserAgent } from '../utils/user-agents';
import { logException } from '../utils/common';
import {
  ScraperExceptionDocument,
  ScraperExceptionSource,
} from '../schemas/scraper-exception.schema';
import { Model } from 'mongoose';

dotenv.config();

export interface ScrapedListing {
  listingUrl?: string;
  rank?: number;
  page?: number;
  price?: number;
  priceString?: string;
  createdAt?: Date;
  nextPage?: string;
}

async function retryOperation<T>(
  operation: () => Promise<T>,
  maxRetries: number = 3,
  delayMs: number = 2000,
  scraperExceptionModel?: Model<ScraperExceptionDocument>,
  context: any = {},
): Promise<T> {
  let lastError: Error;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error as Error;
      if (attempt === maxRetries) break;

      if (scraperExceptionModel) {
        await logException(
          error,
          ScraperExceptionSource.AIRBNB,
          {
            ...context,
            attempt,
            operation: 'retry_operation',
          },
          scraperExceptionModel,
        );
      }

      console.log(`Attempt ${attempt} failed. Retrying in ${delayMs}ms...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError;
}

export async function scrapeAirbnbListings(
  url: string,
  scraperExceptionModel?: Model<ScraperExceptionDocument>,
): Promise<ScrapedListing[]> {
  let browser;
  let context;
  try {
    browser = await chromium.launch({
      headless: true,
      chromiumSandbox: false,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-first-run',
        '--no-zygote',
        '--single-process',
        '--disable-extensions',
      ],
    });

    context = await browser.newContext({
      userAgent: getRandomUserAgent(),
      extraHTTPHeaders: {
        'Accept-Language': 'en-US,en;q=0.9',
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        Connection: 'keep-alive',
        'Upgrade-Insecure-Requests': '1',
      },
    });

    const page = await browser.newPage();

    try {
      // Add random delay between 0-3000ms before first hit
      const randomDelay = Math.floor(Math.random() * 2000);
      // console.log(`Waiting ${randomDelay}ms before accessing the URL...`);
      await new Promise((resolve) => setTimeout(resolve, randomDelay));

      await retryOperation(
        async () => {
          await page.goto(url, {
            waitUntil: 'networkidle',
            timeout: 60000,
          });

          await page.waitForSelector('div[itemprop="itemListElement"]', {
            timeout: 60000,
          });
        },
        3,
        2000,
        scraperExceptionModel,
        { url, operation: 'page_load' },
      );

      const listings = await retryOperation(
        async () => {
          // Explicitly handle serialization from browser context to Node.js
          const browserResults = await page.evaluate(() => {
            const listingElements = document.querySelectorAll(
              'div[itemprop="itemListElement"]',
            );

            return JSON.stringify(
              Array.from(listingElements)
                .map((listing, index) => {
                  try {
                    const linkElement = listing.querySelector(
                      'a[rel="noopener noreferrer nofollow"]',
                    );
                    const priceElement = listing.querySelector(
                      'div[data-testid="price-availability-row"]',
                    );
                    const nextPageElement = document.querySelector(
                      'a[aria-label="Next"]',
                    );

                    // For debugging - log price element text content
                    // console.log("Price element text:", priceElement?.textContent);

                    const priceString = priceElement?.textContent || 'N/A';
                    let price = 0;

                    // Handle all the different price patterns in order of priority

                    // 1. Discounted nightly prices: "$1,174 $825 night$825 per night, originally $1,174"
                    const discountedNightMatch = priceString.match(
                      /\$([\d,]+)\s+night\$[\d,]+\s+per\s+night,\s+originally\s+\$([\d,]+)/,
                    );
                    const altDiscountedNightMatch = priceString.match(
                      /\$([\d,]+)\s+\$([\d,]+)\s+night\$([\d,]+)\s+per\s+night,\s+originally\s+\$([\d,]+)/,
                    );

                    // 2. Regular nightly prices: "$3,388 night$3,388 per night"
                    const nightMatch = priceString.match(
                      /\$([\d,]+)\s+night\$([\d,]+)\s+per\s+night/,
                    );

                    // 3. Discounted total prices for X nights: "$9,702 $8,784Show price breakdown $8,784 for 3 nights, originally $9,702for 3 nights"
                    const discountedTotalMatch = priceString.match(
                      /\$([\d,]+)\s+\$([\d,]+)Show\s+price\s+breakdown\s+\$[\d,]+\s+for\s+(\d+)\s+nights,\s+originally/,
                    );

                    // 4. Regular total prices for X nights: "$4,957Show price breakdown $4,957 for 3 nightsfor 3 nights"
                    const totalNightsMatch = priceString.match(
                      /\$([\d,]+)Show\s+price\s+breakdown\s+\$[\d,]+\s+for\s+(\d+)\s+nights/,
                    );

                    // 5. Discounted monthly prices patterns
                    // Pattern: "$33,040 $30,099Show price breakdown $30,099 monthly, originally $33,040monthly"
                    const discountedMonthlyMatch = priceString.match(
                      /\$([\d,]+)\s+\$([\d,]+)Show\s+price\s+breakdown\s+\$[\d,]+\s+monthly,\s+originally/,
                    );

                    // Pattern: "$85,020 $69,551Show price breakdown $69,551 monthly, originally $85,020monthly"
                    const altDiscountedMonthlyMatch = priceString.match(
                      /\$([\d,]+)\s+\$([\d,]+)Show\s+price\s+breakdown\s+\$([\d,]+)\s+monthly,\s+originally\s+\$([\d,]+)monthly/,
                    );

                    // 6. Regular monthly prices patterns
                    // Pattern: "$86,213Show price breakdown $86,213 monthlymonthly"
                    const monthlyMatch = priceString.match(
                      /\$([\d,]+)Show\s+price\s+breakdown\s+\$([\d,]+)\s+monthly/,
                    );

                    // Alternative monthly patterns
                    const altMonthlyMatch1 =
                      priceString.match(/\$([\d,]+)\s+monthly/i);
                    const altMonthlyMatch2 = priceString.match(
                      /\$([\d,]+)Show\s+price\s+breakdown\s+\$([\d,]+)\s+monthlymonthly/,
                    );

                    // Calculate the price based on the matches
                    if (altDiscountedNightMatch) {
                      // For "$1,174 $825 night$825 per night, originally $1,174" - take $825
                      price = +altDiscountedNightMatch[2].replaceAll(',', '');
                    } else if (discountedNightMatch) {
                      // Alternative discount pattern
                      price = +discountedNightMatch[1].replaceAll(',', '');
                    } else if (nightMatch) {
                      // Regular nightly price
                      price = +nightMatch[1].replaceAll(',', '');
                    } else if (discountedTotalMatch) {
                      // Discounted total for X nights - take the discounted price and divide by nights
                      const totalPrice = +discountedTotalMatch[2].replaceAll(
                        ',',
                        '',
                      );
                      const nights = +discountedTotalMatch[3];
                      price = nights > 0 ? totalPrice / nights : totalPrice;
                    } else if (totalNightsMatch) {
                      // Regular total for X nights
                      const totalPrice = +totalNightsMatch[1].replaceAll(
                        ',',
                        '',
                      );
                      const nights = +totalNightsMatch[2];
                      price = nights > 0 ? totalPrice / nights : totalPrice;
                    } else if (altDiscountedMonthlyMatch) {
                      // Alternative discounted monthly price pattern
                      const discountedPrice =
                        +altDiscountedMonthlyMatch[2].replaceAll(',', '');
                      price = discountedPrice / 28; // Divide by 28 as specified
                    } else if (discountedMonthlyMatch) {
                      // Discounted monthly price
                      const discountedPrice =
                        +discountedMonthlyMatch[2].replaceAll(',', '');
                      price = discountedPrice / 28; // Divide by 28 as specified
                    } else if (altMonthlyMatch2) {
                      // Alternative monthly pattern with "monthlymonthly"
                      const monthlyPrice = +altMonthlyMatch2[1].replaceAll(
                        ',',
                        '',
                      );
                      price = monthlyPrice / 28; // Divide by 28 as specified
                    } else if (monthlyMatch) {
                      // Regular monthly price
                      const monthlyPrice = +monthlyMatch[1].replaceAll(',', '');
                      price = monthlyPrice / 28; // Divide by 28 as specified
                    } else if (altMonthlyMatch1) {
                      // Alternative monthly price format
                      const monthlyPrice = +altMonthlyMatch1[1].replaceAll(
                        ',',
                        '',
                      );
                      price = monthlyPrice / 28; // Divide by 28 as specified
                    } else {
                      // Last resort: try to extract the first price in the string
                      const firstPriceMatch = priceString.match(/\$([\d,]+)/);
                      if (firstPriceMatch) {
                        // Check if the string contains "monthly" anywhere
                        if (priceString.toLowerCase().includes('monthly')) {
                          const extractedPrice = +firstPriceMatch[1].replaceAll(
                            ',',
                            '',
                          );
                          price = extractedPrice / 28;
                        } else {
                          price = +firstPriceMatch[1].replaceAll(',', '');
                        }
                      }
                    }

                    return {
                      nextPage: nextPageElement
                        ? `https://www.airbnb.com${nextPageElement.getAttribute('href')}`
                        : 'N/A',
                      price,
                      priceString, // Keep this for debugging
                      listingUrl: linkElement
                        ? `https://www.airbnb.com${linkElement.getAttribute('href')}`
                        : 'N/A',
                      rank: index + 1,
                    };
                  } catch (error) {
                    return {
                      listingUrl: 'N/A',
                      rank: index + 1,
                      nextPage: 'N/A',
                      price: 0,
                      priceString: 'N/A',
                    };
                  }
                })
                .filter((listing) => listing.listingUrl !== 'N/A'),
            );
          });

          // Parse the JSON result to get the actual listings
          const parsedListings = JSON.parse(browserResults) as ScrapedListing[];

          return parsedListings;
        },
        3,
        2000,
        scraperExceptionModel,
        { url, operation: 'extract_listings' },
      );

      // Check if we have results
      if (listings.length === 0) {
        if (scraperExceptionModel) {
          await logException(
            new Error('No listings found on page'),
            ScraperExceptionSource.AIRBNB,
            { url, operation: 'no_listings_found' },
            scraperExceptionModel,
          );
        }
      }
      return listings;
    } catch (error) {
      if (scraperExceptionModel) {
        await logException(
          error,
          ScraperExceptionSource.AIRBNB,
          {
            url,
            operation: 'scraping_process',
          },
          scraperExceptionModel,
        );
      }
      return [];
    }
  } catch (error) {
    if (scraperExceptionModel) {
      await logException(
        error,
        ScraperExceptionSource.AIRBNB,
        {
          url,
          operation: 'browser_setup',
        },
        scraperExceptionModel,
      );
    }
    return [];
  } finally {
    try {
      if (context) await context.close();
      if (browser) await browser.close();
    } catch (error) {
      console.log('Browser Already Closed');
      // if (scraperExceptionModel) {
      //   await logException(error, ScraperExceptionSource.AIRBNB, {
      //     url,
      //     operation: 'cleanup'
      //   }, scraperExceptionModel);
      // }
    }
  }
}
