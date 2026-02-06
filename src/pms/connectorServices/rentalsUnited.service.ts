import {
  Injectable,
  BadRequestException,
  HttpException,
  HttpStatus,
  forwardRef,
  Inject,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { InjectModel } from '@nestjs/mongoose';
import { Listing, ListingDocument } from '../schemas/listing.schema';
import mongoose, { Model } from 'mongoose';
import { ApiKey, ApiKeyNames } from 'src/apikey/schemas/apikey.schema';
import { User } from 'src/users/schemas/user.schema';
import { parseStringPromise } from 'xml2js';
import {
  MultiUnitPricing,
  MultiUnitPricingDocument,
} from 'src/market/schemas/multiunit-pricing.schema';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { Log, LogDocument, LogStatus, LogTypes } from '../schemas/logs.schema';
import { generateShortPid } from 'src/utils/random';
import { GuestyService } from './guesty.service';
import { NotificationsService } from 'src/notifications/notifications.service';

@Injectable()
export class RentalsUnitedService {
  constructor(
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    @InjectModel(MultiUnitPricing.name, 'listings')
    private multiUnitPricingModel: Model<MultiUnitPricingDocument>,
    private httpService: HttpService,
    private guestyService: GuestyService,
    @Inject(forwardRef(() => NotificationsService))
    private notificationService: NotificationsService,
    @InjectDataSource() private dataSource: DataSource,
    @InjectModel(Log.name, 'listings')
    private logModel: Model<LogDocument>,
  ) {}

  /**
   * Retrieves listings from Rentals United using the provided credentials.
   * @param rentalsUnitedOwnerUsername
   * @param rentalsUnitedUsername
   * @param rentalsUnitedPassword
   * @returns the raw XML string from Rentals United
   */
  async getListings({
    rentalsUnitedOwnerUsername,
    rentalsUnitedUsername,
    rentalsUnitedPassword,
  }: {
    rentalsUnitedOwnerUsername: string;
    rentalsUnitedUsername: string;
    rentalsUnitedPassword: string;
  }): Promise<string> {
    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';

    // Prepare the XML request payload
    const xmlPayload = `
      <Pull_ListOwnerProp_RQ>
        <Authentication>
          <UserName>${rentalsUnitedUsername}</UserName>
          <Password>${rentalsUnitedPassword}</Password>
        </Authentication>
        <Username>${rentalsUnitedOwnerUsername}</Username>
        <IncludeNLA>false</IncludeNLA>
      </Pull_ListOwnerProp_RQ>
    `;

    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      // XML requests to Rentals United typically use POST
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );
      return response.data; // Raw XML string
    } catch (error) {
      throw new BadRequestException(
        'Failed to retrieve listings from Rentals United.',
      );
    }
  }
  /**
   * Retrieves all owners from Rentals United.
   * @param rentalsUnitedUsername
   * @param rentalsUnitedPassword
   * @returns the raw XML string from Rentals United
   */
  async getOwners({
    rentalsUnitedUsername,
    rentalsUnitedPassword,
  }: {
    rentalsUnitedUsername: string;
    rentalsUnitedPassword: string;
  }): Promise<string> {
    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';

    // Prepare the XML request payload
    const xmlPayload = `
      <Pull_ListAllOwners_RQ>
        <Authentication>
          <UserName>${rentalsUnitedUsername}</UserName>
          <Password>${rentalsUnitedPassword}</Password>
        </Authentication>
      </Pull_ListAllOwners_RQ>
    `;

    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      // XML requests to Rentals United typically use POST
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );
      return response.data; // Raw XML string
    } catch (error) {
      throw new BadRequestException(
        'Failed to retrieve listings from Rentals United.',
      );
    }
  }

  /**
   * Synchronize listings from Rentals United into our MongoDB.
   * If a listing exists, update it. If not, create a new one.
   *
   * @param rentalsUnitedUsername The RU username
   * @param rentalsUnitedPassword The RU password
   * @param owner The Owner (User document or ObjectId)
   * @param apiKey The apiKey (ApiKey document or ObjectId)
   */
  async syncListingsFromRentalsUnited({
    rentalsUnitedUsername,
    rentalsUnitedPassword,
    owner,
    apiKey,
  }: {
    rentalsUnitedUsername: string;
    rentalsUnitedPassword: string;
    owner: User | mongoose.Types.ObjectId;
    apiKey: ApiKey | mongoose.Types.ObjectId;
  }): Promise<void> {
    // 1) Get owners list
    const rawOwnersXml = await this.getOwners({
      rentalsUnitedUsername,
      rentalsUnitedPassword,
    });
    const ownerUsernames = await this.parseOwnersFromXml(rawOwnersXml);
    for (const ownerUsername of ownerUsernames) {
      // 2) Loop over each owner and get their listings
      // 2.1) Get the raw XML from Rentals United
      const rawXml = await this.getListings({
        rentalsUnitedOwnerUsername: ownerUsername,
        rentalsUnitedUsername,
        rentalsUnitedPassword,
      });
      await this.parseListingsFromXml(rawXml, owner, apiKey);
    }
  }

  /**
   * Retrieves detailed information for a specific listing from Rentals United
   * @param rentalsUnitedUsername
   * @param rentalsUnitedPassword
   * @param propertyId
   * @returns Raw XML response
   */
  async getListing({
    rentalsUnitedUsername,
    rentalsUnitedPassword,
    propertyId,
  }: {
    rentalsUnitedUsername: string;
    rentalsUnitedPassword: string;
    propertyId: string;
  }): Promise<string> {
    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';

    const xmlPayload = `
    <Pull_ListSpecProp_RQ>
      <Authentication>
        <UserName>${rentalsUnitedUsername}</UserName>
        <Password>${rentalsUnitedPassword}</Password>
      </Authentication>
      <PropertyID>${propertyId}</PropertyID>
    </Pull_ListSpecProp_RQ>
  `;

    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );
      return response.data;
    } catch (error) {
      throw new BadRequestException(
        `Failed to retrieve listing ${propertyId} from Rentals United.`,
      );
    }
  }

  /**
   * Parses detailed listing information from XML and updates the database
   */
  async parseDetailedListingFromXml(rawXml: string) {
    let parsedXml: any;
    try {
      parsedXml = await parseStringPromise(rawXml);
    } catch (error) {
      throw new BadRequestException('Failed to parse XML from Rentals United.');
    }

    // Validate response status
    const statusNode = parsedXml?.Pull_ListSpecProp_RS?.Status?.[0];
    if (!statusNode || statusNode._ !== 'Success' || statusNode.$.ID !== '0') {
      throw new BadRequestException('Invalid Rentals United response status.');
    }

    const property = parsedXml?.Pull_ListSpecProp_RS?.Property?.[0];
    if (!property) throw new BadRequestException('No property data found');

    // Extract basic information
    const coordinates = property.Coordinates?.[0];
    const checkInOut = property.CheckInOut?.[0];
    const descriptions = property.Descriptions?.[0]?.Description || [];
    const amenities = property.Amenities?.[0]?.Amenity || [];
    const images = property.Images?.[0]?.Image || [];

    // Prepare address information
    const address = {
      street: property.Street?.[0] || '',
      zipcode: property.ZipCode?.[0] || '',
      city: '', // Will need to be derived from DetailedLocationID
      state: '',
      country: '',
      countryCode: '',
      latitude: coordinates?.Latitude?.[0] || null,
      longitude: coordinates?.Longitude?.[0] || null,
    };

    // Prepare check-in/out information
    const checkInOutInfo = {
      checkInStart: checkInOut?.CheckInFrom?.[0] || '',
      checkInEnd: checkInOut?.CheckInTo?.[0] || '',
      checkOutTime: checkInOut?.CheckOutUntil?.[0] || '',
      checkInLocation: checkInOut?.Place?.[0] || '',
    };

    // Prepare descriptions
    const descriptionMap = new Map<number, string>();
    descriptions.forEach((desc) => {
      const langId = parseInt(desc.$.LanguageID, 10);
      descriptionMap.set(langId, desc.Text?.[0]?.trim());
    });

    // Prepare amenities (using RU's amenity IDs)
    const parsedAmenities = amenities.map((a) => ({
      id: a._,
      count: parseInt(a.$.Count, 10) || 1,
    }));

    // Prepare images
    const parsedImages = images.map((img) => ({
      url: img._,
      typeId: parseInt(img.$.ImageTypeID, 10),
      referenceId: parseInt(img.$.ImageReferenceID, 10),
      isMain: parseInt(img.$.ImageTypeID, 10) === 1, // Type 1 is main image
    }));

    // Prepare composition rooms
    const compositionRooms =
      property.CompositionRooms?.[0]?.CompositionRoomID || [];
    const parsedRooms = compositionRooms.map((room) => ({
      id: room._,
      count: parseInt(room.$.Count, 10) || 1,
    }));

    // Prepare update data
    const updateData = {
      address,
      latitude: address.latitude,
      longitude: address.longitude,
      description: descriptionMap.get(1) || '', // Default to English description
      checkInInstructions: checkInOutInfo,
      amenities: parsedAmenities,
      images: parsedImages.map((img) => (img.url ? img.url : null)),
      roomComposition: parsedRooms,
      propertyType: this.mapPropertyType(property.PropertyTypeID?.[0]),
      maxGuests: parseInt(property.CanSleepMax?.[0], 10) || 0,
      bedrooms: this.countBedrooms(parsedRooms),
      bathrooms: this.countBathrooms(parsedRooms),
      size: parseInt(property.Space?.[0], 10) || null,
      floor: parseInt(property.Floor?.[0], 10) || null,
      licenseNumber: property.LicenseNumber?.[0] || null,
      metadata: {
        ruSpecific: {
          detailedLocationId: property.DetailedLocationID?.[0]?._,
          locationTypeId: property.DetailedLocationID?.[0]?.$.TypeID,
          cancellationPolicies:
            property.CancellationPolicies?.[0]?.CancellationPolicy || [],
          paymentMethods: property.PaymentMethods?.[0]?.PaymentMethod || [],
        },
      },
    };

    return updateData;
  }

  // Helper methods
  private mapPropertyType(propertyTypeId: string): string {
    const typeMap: { [key: string]: string } = {
      '1': 'House',
      '2': 'Apartment',
      '3': 'Villa',
      '4': 'Cottage',
    };
    return typeMap[propertyTypeId] || 'Other';
  }

  private countBedrooms(rooms: any[]): number {
    return rooms.reduce((acc, room) => {
      // Assuming CompositionRoomID 249 is Bedroom (verify with RU documentation)
      return room.id === '249' ? acc + room.count : acc;
    }, 0);
  }

  private countBathrooms(rooms: any[]): number {
    return rooms.reduce((acc, room) => {
      // Assuming CompositionRoomID 257 is Bathroom (verify with RU documentation)
      return room.id === '257' ? acc + room.count : acc;
    }, 0);
  }

  async parseOwnersFromXml(rawXml: string): Promise<string[]> {
    // 2) Parse the XML into a JavaScript object
    let parsedXml: any;
    try {
      parsedXml = await parseStringPromise(rawXml);
    } catch (error) {
      throw new BadRequestException('Failed to parse XML from Rentals United.');
    }

    /**
     * <Pull_ListAllOwners_RS>
     * <Status ID="0">Success</Status>
     * <ResponseID>b8057c27e2a84447b6d94fa60a2a533f</ResponseID>
     * <Owners>
     *   <Owner OwnerID="553968">
     *       <FirstName>John</FirstName>
     *       <SurName>Smith</SurName>
     *       <Email>john.smith@domain.com</Email>
     *       <Phone>+48 22 000 00 00</Phone>
     *         <User>
     *           <UserName>john.smith@domain.com</UserName>
     *         </User>
     *       <UserAccountId>2012</UserAccountId>
     *   </Owner>
     * </Owners>
     * </Pull_ListAllOwners_RS>
     */

    // 3) Validate the response status
    const statusNode = parsedXml?.Pull_ListAllOwners_RS?.Status?.[0];
    if (!statusNode || statusNode._ !== 'Success' || statusNode.$.ID !== '0') {
      throw new BadRequestException(
        'Invalid Rentals United response status for owners.',
      );
    }

    // 4) Extract the Owners array
    const owners = parsedXml?.Pull_ListAllOwners_RS?.Owners?.[0]?.Owner ?? [];

    const userNames = [];
    // 5) Iterate over each Owner and extract their UserName
    for (const owner of owners) {
      const userName = owner?.User?.[0]?.UserName?.[0];
      if (userName) {
        userNames.push(userName);
      }
    }
    return userNames;
  }

  async parseListingsFromXml(
    rawXml: string,
    owner: User | mongoose.Types.ObjectId,
    apiKey: ApiKey | mongoose.Types.ObjectId,
  ): Promise<void> {
    // 2) Parse the XML into a JavaScript object
    let parsedXml: any;
    try {
      parsedXml = await parseStringPromise(rawXml);
    } catch (error) {
      throw new BadRequestException('Failed to parse XML from Rentals United.');
    }

    /**
     * The structure from Rentals United (based on your example) typically looks like:
     *
     * <Pull_ListOwnerProp_RS>
     *   <Status ID="0">Success</Status>
     *   <ResponseID>...</ResponseID>
     *   <Properties>
     *     <Property>
     *       <ID BuildingID="12576" BuildingName="...">2789103</ID>
     *       <Name>Stunning Apt W/ Parking ...</Name>
     *       <OwnerID>564062</OwnerID>
     *       <DetailedLocationID TypeID="4">55888</DetailedLocationID>
     *       <LastMod NLA="false" Active="true">2024-12-24 00:18:38</LastMod>
     *       <DateCreated>2020-09-24</DateCreated>
     *     </Property>
     *     ...
     *   </Properties>
     * </Pull_ListOwnerProp_RS>
     */

    // 3) Validate the response status

    const statusNode = parsedXml?.Pull_ListOwnerProp_RS?.Status?.[0];
    if (!statusNode || statusNode._ !== 'Success' || statusNode.$.ID !== '0') {
      throw new BadRequestException(
        'Invalid Rentals United response status for listings.',
      );
    }

    // 4) Extract the Properties array
    const properties =
      parsedXml?.Pull_ListOwnerProp_RS?.Properties?.[0]?.Property ?? [];

    // 5) Iterate over each Property and map to your Listing schema
    for (const property of properties) {
      // -- Extract relevant fields from the XML structure --
      const propertyId = property.ID?.[0]?._ ?? property.ID?.[0];
      // property.ID might be an object with both text content and attributes
      const buildingId = property.ID?.[0]?.$?.BuildingID;
      const buildingName = property.ID?.[0]?.$?.BuildingName;
      const propertyName = property.Name?.[0] || '';
      const propertyOwnerId = property.OwnerID?.[0] || '';
      const locationTypeId = property.DetailedLocationID?.[0]?.$?.TypeID;
      const detailedLocationId = property.DetailedLocationID?.[0]?._;
      const lastModDate = property.LastMod?.[0] || null;
      const isActive = property.LastMod?.[0]?.$?.Active === 'true';
      const dateCreated = property.DateCreated?.[0] || null;

      // -- Construct a filter to see if listing already exists in our DB --
      const filter = {
        pms: ApiKeyNames.RentalsUnited,
        externalListingId: propertyId,
        owner: owner,
      };

      // -- Map the relevant fields to your Listing schema fields --
      const updateData: Partial<Listing> = {
        owner: owner as User,
        apiKey: apiKey as ApiKey,
        pms: ApiKeyNames.RentalsUnited,
        externalListingId: propertyId?.toString(),
        name: propertyName,

        // Optional: We'll store the rest of the data into a single "description"
        // field for now, or a "metadata" object to keep extra data if we wish:

        // If you need to store more data, you can do so here:
        // For now, let's keep propertyType and address minimal
        propertyType: 'apartment', // Hard-coded as an example

        // Because the RU "Pull_ListOwnerProp_RS" doesn't give us address details,
        // we can keep it empty or fill with placeholders:
        address: {
          street: '',
          city: '',
          state: '',
          zipcode: '',
          country: '',
          countryCode: '',
        },

        // Indicate that the listing is active or inactive
        // Your schema does not have an isActive field, but if you want to store
        // something about the RU "Active" attribute, you could do so, e.g.:
        // enablePriceSync: isActive, // just an example usage

        // If you want to store them in a new field called "metadata",
        // you could add a "metadata" property to your Listing interface
        // or store it in "description" for now:
        // Example for storing leftover info in "description":
        description: `Building: ${buildingName} (ID: ${buildingId})
                      RU OwnerID: ${propertyOwnerId}
                      DetailedLocationID: ${detailedLocationId}
                      LocationTypeID: ${locationTypeId}
                      LastMod: ${lastModDate}
                      IsActive: ${isActive}
                      DateCreated: ${dateCreated}`,
      };

      // Also add them in multiunit pricints table
      await this.multiUnitPricingModel.findOneAndUpdate(
        {
          owner: owner,
          id: propertyId,
          pms: ApiKeyNames.RentalsUnited,
        },
        {
          pms: ApiKeyNames.RentalsUnited,
          id: propertyId,
          owner: owner as User,
          multiunit_id: propertyId,
          neighborhood_class: null,
          beyond_pricing_id: null,
          ru_pricing_id: null,
          city_class: null,
          property_type_class: null,
          global_class: 'gptpricing_default',
          price_labs_id: null,
          apiKey: apiKey as ApiKey,
        },
        {
          upsert: true,
          new: true,
        },
      );

      // 6) Upsert the record in your listings collection
      await this.listingModel.findOneAndUpdate(filter, updateData, {
        upsert: true,
        new: true,
      });
    }
  }

  /**
   * Deletes a listing from our database by its externalListingId and pms.
   * @param externalListingId
   * @param pms
   * @param owner
   */
  async deleteListing(
    externalListingId: string,
    pms: string,
    owner: User | mongoose.Types.ObjectId,
  ): Promise<void> {
    await this.listingModel.findOneAndDelete({
      externalListingId,
      pms,
      owner,
    });
  }

  async fetchPropertyPrices(
    listingId: string,
    dateFrom: string,
    dateTo: string,
  ): Promise<any[]> {
    console.log('fetching property prices for listingId', listingId);

    // Existing date validation logic
    const fromDate = new Date(dateFrom + 'T00:00:00.000Z');
    const toDate = new Date(dateTo + 'T00:00:00.000Z');

    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
      throw new BadRequestException(
        'Invalid date format. Please use YYYY-MM-DD format.',
      );
    }

    if (fromDate > toDate) {
      throw new BadRequestException(
        'Start date must be earlier than or equal to end date.',
      );
    }

    const formattedDateFrom = fromDate.toISOString().split('T')[0];
    const formattedDateTo = toDate.toISOString().split('T')[0];

    const xmlRequest = `
      <Pull_ListPropertyPrices_RQ>
        <Authentication>
          <UserName>michaelort@ortpropertygroup.com</UserName>
          <Password>vmrr28syoPy9KL!</Password>
        </Authentication>
        <PropertyID>${listingId}</PropertyID>
        <DateFrom>${formattedDateFrom}</DateFrom>
        <DateTo>${formattedDateTo}</DateTo>
        <PricingModelMode>2</PricingModelMode>
      </Pull_ListPropertyPrices_RQ>
    `;

    try {
      // Generate random delay between retries (3s to 5s)
      const getRandomDelay = () =>
        Math.floor(Math.random() * (5000 - 3000 + 1)) + 3000;
      const delay = getRandomDelay();

      const responseData = await this.guestyService.fetchWithRetry(
        'https://rm.rentalsunited.com/api/Handler.ashx',
        { 'Content-Type': 'application/xml' },
        5, // Retry
        delay, // Fixed random delay between retries
        true, // Throw error after retries exhausted
        'POST',
        xmlRequest,
        // Validation function to check for XML errors
        (data) =>
          !(typeof data === 'string' && data.trim().startsWith('<error')),
      );

      const result = await parseStringPromise(responseData);

      if (result?.Pull_ListPropertyPrices_RS?.Status?.[0]?._ !== 'Success') {
        throw new BadRequestException('API request failed');
      }

      const formattedData = [];
      const seasons =
        result.Pull_ListPropertyPrices_RS.Prices?.[0]?.Season || [];

      for (const season of seasons) {
        const dateRange = `${season.$.DateFrom} to ${season.$.DateTo}`;
        const entry = {
          [dateRange]: {
            basePrice: season.Price?.[0] || null,
            los: [],
          },
        };

        // Handle LOS prices
        const losses = season.LOSS?.[0]?.LOS || [];
        for (const los of losses) {
          entry[dateRange].los.push({
            nights: los.$.Nights,
            price: los.Price?.[0] || null,
          });
        }

        formattedData.push(entry);
      }

      return formattedData;
    } catch (error) {
      throw new BadRequestException(
        `Failed to fetch property prices: ${error.message}`,
      );
    }
  }

  async createLosRecords(
    listingId: string,
    startDate?: string,
    endDate?: string,
    email?: string,
    parentListingId?: string,
  ): Promise<any> {
    // Generate a unique process ID (pid)
    const pid = generateShortPid();

    try {
      // Initialize log with pid
      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 1,
        log: 'Starting LOS pricing records creation process',
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Info,
      });

      // Set default dates if not provided
      const effectiveStartDate =
        startDate || new Date().toISOString().split('T')[0];
      let effectiveEndDate = endDate;

      if (!effectiveEndDate) {
        // Default to 30 days from start date if not provided
        const endDateObj = new Date(effectiveStartDate);
        endDateObj.setDate(endDateObj.getDate() + 30);
        effectiveEndDate = endDateObj.toISOString().split('T')[0];
      }

      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 2,
        log: `Setting up date range: ${effectiveStartDate} to ${effectiveEndDate}`,
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Info,
      });

      // First, fetch LOS pricing data from the database to check if we have data
      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 2,
        log: 'Fetching LOS pricing data from database',
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Info,
      });

      let query = `
        SELECT DATE_FORMAT(date, '%Y-%m-%d') AS date, los, price
        FROM los_pricing
        WHERE multiunit_id = ?
        AND los IS NOT NULL
        AND price IS NOT NULL
      `;

      // Execute the query using the service's data source or a database connection
      const queryParams = [parentListingId];

      if (startDate && endDate) {
        query += ` AND date BETWEEN ? AND ?`;
        queryParams.push(startDate, endDate);
      } else if (startDate) {
        query += ` AND date >= ?`;
        queryParams.push(startDate);
      } else if (endDate) {
        query += ` AND date <= ?`;
        queryParams.push(endDate);
      }

      // Order the results for processing
      query += ` ORDER BY date, los`;

      try {
        // Use the injected dataSource
        const pricingData = await this.dataSource.query(query, queryParams);

        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 2,
          log: `Retrieved ${pricingData?.length || 0} LOS pricing records from database with payload ${JSON.stringify(pricingData)}`,
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Success,
        });

        if (!pricingData || pricingData.length === 0) {
          const errorMessage = `No LOS pricing data found in database for listing ${listingId}`;

          await this.logModel.create({
            pid,
            externalListingId: listingId,
            level: 3,
            log: errorMessage,
            type: LogTypes.PriceSync,
            email: email,
            status: LogStatus.Failed,
          });

          await this.notificationService.postToSlack(
            `🚨 Pricing Sync Error: ${listingId}\n\nNo LOS pricing data found in database. Cannot post prices to Rentals United.`,
          );

          throw new BadRequestException(
            errorMessage + '. Cannot proceed with price sync.',
          );
        }

        // Data exists in DB, now post default high prices first
        const defaultPrice = '5000';
        const defaultLosPrice = '5000'; // High price for 30-day stays

        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 2,
          log: 'Creating default pricing XML with high prices',
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Info,
        });

        // Create and post the default prices XML
        const defaultPricesXml = `
        <Push_PutPrices_RQ>
        <Authentication>
            <UserName>michaelort@ortpropertygroup.com</UserName>
            <Password>vmrr28syoPy9KL!</Password>
        </Authentication>
        <Prices PropertyID="${listingId}">
            <Season DateFrom="${effectiveStartDate}" DateTo="${effectiveEndDate}">
                <Price>${defaultPrice}</Price>
                <LOSS>
                    <LOS Nights="30">
                        <Price>${defaultLosPrice}</Price>
                    </LOS>
                </LOSS>
            </Season>
        </Prices>
        </Push_PutPrices_RQ>
        `;

        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 2,
          log: 'Posting default prices to Rentals-United API',
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Info,
        });

        // Post default prices to Rentals-United
        const defaultResponse =
          await this.postToRentalsUnited(defaultPricesXml);
        const rawXml = await parseStringPromise(defaultResponse);

        // Create log for API response
        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 2,
          log:
            'Response from RentalsUnited API: ' +
            JSON.stringify(rawXml.Push_PutPrices_RS?.ResponseID[0]),
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Success,
        });

        // Create log for checking synced data
        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 3,
          log: 'Verifying synced data from Rentals United',
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Info,
        });

        // Fetch and verify the updated prices
        const priceResponse = await this.fetchPropertyPrices(
          listingId,
          effectiveStartDate,
          effectiveEndDate,
        );
        const priceData = priceResponse;

        // Create log for price verification
        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 4,
          log:
            'Price verification response from RentalsUnited API: ' +
            JSON.stringify(priceData),
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Success,
        });

        // Group the data by date
        const groupedByDate = {};
        pricingData.forEach((item) => {
          const dateStr = new Date(item.date).toISOString().split('T')[0];
          if (!groupedByDate[dateStr]) {
            groupedByDate[dateStr] = [];
          }
          groupedByDate[dateStr].push({
            los: item.los,
            price: parseFloat(item.price),
          });
        });

        // Process data in chunks to avoid large payloads
        const MAX_CHUNK_SIZE = 30; // Process 30 days at a time
        const allDates = Object.keys(groupedByDate).sort();
        const chunks = [];

        // Split dates into chunks
        for (let i = 0; i < allDates.length; i += MAX_CHUNK_SIZE) {
          chunks.push(allDates.slice(i, i + MAX_CHUNK_SIZE));
        }

        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 2,
          log: `Processing ${allDates.length} dates in ${chunks.length} chunks with data: ${chunks}`,
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Info,
        });

        const responses = [];
        let successCount = 0;
        let failureCount = 0;

        // Process each chunk
        for (const dateChunk of chunks) {
          const seasonXmlParts = [];

          // Generate XML for each date in the chunk
          for (const dateStr of dateChunk) {
            const prices = groupedByDate[dateStr];
            const losXmlParts = [];

            // Create XML for each LOS price
            for (const price of prices) {
              // Skip LOS records with nights <= 0 (must be positive integers for Rentals United)
              if (price.los <= 0) continue;

              losXmlParts.push(`
                  <LOS Nights="${price.los}">
                      <Price>${price.price.toFixed(2)}</Price>
                  </LOS>`);
            }

            // Create season XML for this date
            seasonXmlParts.push(`
              <Season DateFrom="${dateStr}" DateTo="${dateStr}">
                  <Price>${prices[0]?.price.toFixed(2) || defaultPrice}</Price>
                  <LOSS>${losXmlParts.join('')}
                  </LOSS>
              </Season>`);
          }

          // Create full XML for this chunk
          const chunkXml = `
          <Push_PutPrices_RQ>
          <Authentication>
              <UserName>michaelort@ortpropertygroup.com</UserName>
              <Password>vmrr28syoPy9KL!</Password>
          </Authentication>
          <Prices PropertyID="${listingId}">${seasonXmlParts.join('')}
          </Prices>
          </Push_PutPrices_RQ>
          `;

          // Post this chunk to Rentals-United
          try {
            await this.logModel.create({
              pid,
              externalListingId: listingId,
              level: 3,
              log: `Posting chunk for dates ${dateChunk[0]} to ${dateChunk[dateChunk.length - 1]} with payload ${chunkXml}`,
              type: LogTypes.PriceSync,
              email: email,
              status: LogStatus.Info,
            });

            const response = await this.postToRentalsUnited(chunkXml);
            const chunkRawXml = await parseStringPromise(response);
            const chunkStatusId =
              chunkRawXml.Push_PutPrices_RS?.Status?.[0]?.$?.ID;
            const chunkStatusMessage =
              chunkRawXml.Push_PutPrices_RS?.Status?.[0]?._;
            const isChunkSuccess =
              chunkStatusId === '0' && chunkStatusMessage === 'Success';

            responses.push({
              chunk: dateChunk,
              response,
            });

            if (isChunkSuccess) {
              successCount++;
              await this.logModel.create({
                pid,
                externalListingId: listingId,
                level: 3,
                log: `Successfully processed chunk for dates ${dateChunk[0]} to ${dateChunk[dateChunk.length - 1]} with payload ${chunkXml} and received response: ${response}`,
                type: LogTypes.PriceSync,
                email: email,
                status: LogStatus.Success,
              });
            } else {
              failureCount++;
              await this.logModel.create({
                pid,
                externalListingId: listingId,
                level: 4,
                log: `Chunk failed for dates ${dateChunk[0]} to ${
                  dateChunk[dateChunk.length - 1]
                }: Status ID ${chunkStatusId} - ${chunkStatusMessage}`,
                type: LogTypes.PriceSync,
                email: email,
                status: LogStatus.Failed,
              });
              await this.notificationService.postToSlack(
                `🚨 Chunk Pricing Failure for ${listingId}: ` +
                  `Dates ${dateChunk[0]} to ${dateChunk[dateChunk.length - 1]} ` +
                  `(Status ${chunkStatusId}: ${chunkStatusMessage})`,
              );
            }
          } catch (error) {
            await this.logModel.create({
              pid,
              externalListingId: listingId,
              level: 4,
              log: `Error posting chunk ${dateChunk[0]} to ${dateChunk[dateChunk.length - 1]}: ${error.message}`,
              type: LogTypes.PriceSync,
              email: email,
              status: LogStatus.Failed,
            });

            responses.push({
              chunk: dateChunk,
              error: error.message,
            });

            failureCount++;
          }
        }

        if (failureCount > 0) {
          await this.notificationService.postToSlack(
            `🚨 Pricing Post Failure Alert: Property ${listingId} failed to update prices ${failureCount} time(s). Please investigate.`,
          );
        }

        if (successCount > 0) {
          await this.notificationService.postToSlack(
            `✅ Pricing Post Success Alert: Property ${listingId} ${successCount} time(s).`,
          );
        }

        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 1,
          log: `LOS pricing creation completed. Success: ${successCount} chunks, Failed: ${failureCount} chunks`,
          type: LogTypes.PriceSync,
          email: email,
          status: failureCount > 0 ? LogStatus.Failed : LogStatus.Success,
        });

        // Update price sync time
        await this.listingModel.findOneAndUpdate(
          {
            externalListingId: listingId,
          },
          {
            $set: {
              priceSyncedAt: new Date(),
            },
          },
        );

        return {
          status: 'success',
          pid,
          message: `Processed ${allDates.length} dates in ${chunks.length} chunks for Rentals-United`,
          successCount,
          failureCount,
          defaultResponse,
          chunkResponses: responses,
        };
      } catch (dbError) {
        await this.logModel.create({
          pid,
          externalListingId: listingId,
          level: 4,
          log: `Database query error: ${dbError.message}`,
          type: LogTypes.PriceSync,
          email: email,
          status: LogStatus.Failed,
        });

        await this.notificationService.postToSlack(
          `🚨 Pricing Post Failure Alert: Property ${listingId} failed to update prices. Please investigate.`,
        );

        throw new BadRequestException(
          `Database query error: ${dbError.message}`,
        );
      }
    } catch (error) {
      await this.logModel.create({
        pid,
        externalListingId: listingId,
        level: 4,
        log: `Failed to create Rentals-United LOS records: ${error.message}`,
        type: LogTypes.PriceSync,
        email: email,
        status: LogStatus.Failed,
      });

      console.error('Error creating Rentals-United LOS records:', error);
      throw new BadRequestException(
        `Failed to create Rentals-United LOS records: ${error.message}`,
      );
    }
  }

  /**
   * Posts XML data to Rentals-United API
   * @param xmlData The XML data to post
   * @returns The API response
   */
  private async postToRentalsUnited(xmlData: string): Promise<any> {
    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
    const headers = {
      'Content-Type': 'application/xml',
    };

    // Generate a random delay between 3000ms (3s) and 20000ms (20s)
    const getRandomDelay = () =>
      Math.floor(Math.random() * (20000 - 3000 + 1)) + 3000;

    try {
      const response = await this.guestyService.fetchWithRetry(
        url,
        headers,
        1000, // Retry 1000 times if any chunk fails - 1000 retry because pricing app was posting concurrent/repeated requests
        getRandomDelay(), // Delay 3000ms between retries
        true, // Throw errors after retries exhausted
        'POST', // HTTP method
        xmlData, // XML payload
        // Add validation function to check for XML errors
        (data) =>
          !(typeof data === 'string' && data.trim().startsWith('<error')),
      );

      console.log('FINAL RENTALS UNITED RESPONSE:', response);
      return response;
    } catch (error) {
      const errorMessage = `Failed to post to Rentals-United: ${error.response?.data?.message || error.message}`;

      // Log the error to your logging model
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });

      // Throw an appropriate HTTP exception
      throw new HttpException(
        errorMessage,
        error.response?.status || HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * Fetches pricing data from both database and Rentals United API
   * @param listingId The property ID
   * @param startDate Start date for the price range
   * @param endDate End date for the price range
   * @returns Combined pricing data from both sources
   */
  async getPricingData(
    listingId: string,
    startDate: string,
    endDate: string,
  ): Promise<{
    dbData: any[];
    ruData: any[];
  }> {
    try {
      // 1. Fetch data from database
      let dbQuery = `
        SELECT date, los, price
        FROM los_pricing
        WHERE multiunit_id = ?
        AND los IS NOT NULL
        AND price IS NOT NULL
      `;

      const queryParams = [listingId];

      if (startDate && endDate) {
        dbQuery += ` AND date BETWEEN ? AND ?`;
        queryParams.push(startDate, endDate);
      } else if (startDate) {
        dbQuery += ` AND date >= ?`;
        queryParams.push(startDate);
      } else if (endDate) {
        dbQuery += ` AND date <= ?`;
        queryParams.push(endDate);
      }

      dbQuery += ` ORDER BY date, los`;

      const dbData = await this.dataSource.query(dbQuery, queryParams);

      interface LosEntry {
        nights: string;
        price: number;
      }

      interface GroupedData {
        basePrice: number | null;
        los: LosEntry[];
      }

      // Extract and standardize the dates to ensure consistency
      const requestedStartDate = new Date(startDate);
      requestedStartDate.setHours(0, 0, 0, 0);

      const dbGrouped = dbData.reduce(
        (acc: Record<string, GroupedData>, item) => {
          // Force date to be treated in UTC to avoid timezone issues
          const itemDate = new Date(item.date);
          itemDate.setHours(12, 0, 0, 0); // Set to noon to avoid timezone shifts

          // Format date as YYYY-MM-DD
          const dateKey = itemDate.toISOString().split('T')[0];

          // Skip dates before the requested start date
          if (new Date(dateKey) < requestedStartDate) {
            return acc;
          }

          if (!acc[dateKey]) {
            acc[dateKey] = {
              basePrice: null,
              los: [],
            };
          }

          if (item.los === 1) {
            acc[dateKey].basePrice = parseFloat(item.price);
          }
          if (item.los !== 0) {
            acc[dateKey].los.push({
              nights: item.los.toString(),
              price: item.price.toString(),
            });
          }

          return acc;
        },
        {},
      );

      // Now TypeScript knows the structure of 'data'
      const formattedDbData = Object.entries(dbGrouped).map(
        ([date, data]: [string, GroupedData]) => ({
          [`${date} to ${date}`]: {
            basePrice: data.basePrice,
            los: data.los.sort(
              (a, b) => parseInt(a.nights) - parseInt(b.nights),
            ),
          },
        }),
      );

      // 3. Fetch and format RU data
      const ruResponse = await this.fetchPropertyPrices(
        listingId,
        startDate,
        endDate,
      );
      const ruData = Array.isArray(ruResponse) ? ruResponse : [];

      // 4. Combine data from both sources
      // interface PriceData {
      //   [key: string]: {
      //     basePrice: number | null;
      //     los: LosEntry[];
      //   };
      // }

      // const combinedData = [...formattedDbData, ...ruData].sort(
      //   (a: PriceData, b: PriceData) => {
      //     const getDate = (obj: PriceData) =>
      //       Object.keys(obj)[0].split(' to ')[0];
      //     return (
      //       new Date(getDate(a)).getTime() - new Date(getDate(b)).getTime()
      //     );
      //   },
      // );

      return {
        dbData: formattedDbData,
        ruData,
      };
    } catch (error) {
      throw new BadRequestException(
        `Failed to fetch pricing data: ${error.message}`,
      );
    }
  }

  /**
   * Fetches property availability calendar from Rentals United
   * @param rentalsUnitedUsername RU username
   * @param rentalsUnitedPassword RU password
   * @param propertyId Property ID to fetch calendar for
   * @param dateFrom Start date (YYYY-MM-DD format)
   * @param dateTo End date (YYYY-MM-DD format)
   * @returns Parsed calendar data
   */
  async fetchPropertyAvailabilityCalendar({
    rentalsUnitedUsername,
    rentalsUnitedPassword,
    propertyId,
    dateFrom,
    dateTo,
  }: {
    rentalsUnitedUsername: string;
    rentalsUnitedPassword: string;
    propertyId: string;
    dateFrom: string;
    dateTo: string;
  }): Promise<{
    status: string;
    propertyId: string;
    dateRange: {
      from: string;
      to: string;
    };
    calendar: Array<{
      date: string;
      isAvailable: boolean;
      changeoverType?: 'CI' | 'CO' | 'X';
      minimumStay?: number;
      maximumStay?: number;
      unitsAvailable?: number;
      reservations?: number;
    }>;
  }> {
    console.log(dateFrom, dateTo);
    // Validate date format
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(dateFrom) || !dateRegex.test(dateTo)) {
      throw new BadRequestException(
        'Invalid date format. Please use YYYY-MM-DD format.',
      );
    }

    // Validate date range
    const fromDate = new Date(dateFrom);
    const toDate = new Date(dateTo);

    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
      throw new BadRequestException('Invalid dates provided.');
    }

    if (fromDate > toDate) {
      throw new BadRequestException(
        'Start date must be before or equal to end date.',
      );
    }

    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';

    // Prepare the XML request payload
    const xmlPayload = `
    <Pull_ListPropertyAvailabilityCalendar_RQ>
      <Authentication>
        <UserName>${rentalsUnitedUsername}</UserName>
        <Password>${rentalsUnitedPassword}</Password>
      </Authentication>
      <PropertyID>${propertyId}</PropertyID>
      <DateFrom>${dateFrom}</DateFrom>
      <DateTo>${dateTo}</DateTo>
    </Pull_ListPropertyAvailabilityCalendar_RQ>
  `;

    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      // Make the API request
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );

      // Parse the XML response
      const parsedXml = await parseStringPromise(response.data);

      // Check response status
      const responseData = parsedXml?.Pull_ListPropertyAvailabilityCalendar_RS;
      const status = responseData?.Status?.[0];

      if (!status || status._ !== 'Success' || status.$.ID !== '0') {
        const errorMessage = status?._ || 'Unknown error';
        throw new BadRequestException(
          `Rentals United API error: ${errorMessage}`,
        );
      }

      // Extract calendar data
      const propertyCalendar = responseData?.PropertyCalendar?.[0];
      if (!propertyCalendar) {
        throw new BadRequestException('No calendar data found in response');
      }

      // Parse individual calendar days
      const calendarDays = propertyCalendar.CalDay || [];
      const calendar = calendarDays.map((day: any) => {
        const dayData: any = {
          date: day.$.Date,
          isAvailable: day.IsBlocked?.[0] !== 'true', // IsBlocked=false means available
          unitsAvailable: parseInt(day.$.Units, 10) || 0,
          reservations: parseInt(day.$.Reservations, 10) || 0,
        };

        // Add optional fields if they exist
        if (day.MinStay?.[0]) {
          dayData.minimumStay = parseInt(day.MinStay[0], 10);
        }

        if (day.MaxStay?.[0]) {
          dayData.maximumStay = parseInt(day.MaxStay[0], 10);
        }

        if (day.Changeover?.[0]) {
          const changeoverValue = day.Changeover[0];
          // Map Rentals United changeover values to your types
          // 1 = Check-in only (CI), 2 = Check-out only (CO), 3 = Both (X), 4 = Neither
          const changeoverMap: {
            [key: string]: 'CI' | 'CO' | 'X' | undefined;
          } = {
            '1': 'CI',
            '2': 'CO',
            '3': 'X',
          };
          dayData.changeoverType = changeoverMap[changeoverValue];
        }

        // Add MSMXTypeID if present
        if (day.$.MSMXTypeID) {
          dayData.msmxTypeId = parseInt(day.$.MSMXTypeID, 10);
        }

        return dayData;
      });

      // Return formatted response
      return {
        status: 'success',
        propertyId: propertyCalendar.$.PropertyID || propertyId,
        dateRange: {
          from: dateFrom,
          to: dateTo,
        },
        calendar: calendar.sort(
          (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
        ),
      };
    } catch (error) {
      // If it's already a BadRequestException, throw it as is
      if (error instanceof BadRequestException) {
        throw error;
      }

      // Log and throw a generic error
      console.error('Error fetching property availability calendar:', error);
      throw new BadRequestException(
        `Failed to fetch property availability calendar: ${error.message}`,
      );
    }
  }
}
