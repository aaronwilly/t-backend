import { ApiProperty } from '@nestjs/swagger';

export class AddressDto {
  @ApiProperty({
    description: 'Street address of the property',
    example: '123 Main St',
    required: false,
  })
  street?: string;

  @ApiProperty({
    description: 'City where the property is located',
    example: 'New York',
    required: false,
  })
  city?: string;

  @ApiProperty({
    description: 'State where the property is located',
    example: 'NY',
    required: false,
  })
  state?: string;

  @ApiProperty({
    description: 'ZIP code of the property location',
    example: '10001',
    required: false,
  })
  zipcode?: string;

  @ApiProperty({
    description: 'Country where the property is located',
    example: 'USA',
    required: false,
  })
  country?: string;

  @ApiProperty({
    description: 'ISO country code',
    example: 'US',
    required: false,
  })
  countryCode?: string;
}

export class ListingDto {
  @ApiProperty({
    description: 'Unique identifier of the listing owner',
    example: '60d0fe4f5311236168a109ca',
  })
  owner: string;

  @ApiProperty({
    description: 'Listing is active',
    example: true,
  })
  active: string;
  @ApiProperty({
    description: 'Listing is listed',
    example: true,
  })
  isListed: string;

  @ApiProperty({
    description: 'Enable price sync for the listing',
    example: true,
  })
  enablePriceSync: boolean;

  @ApiProperty({
    description: 'Unique identifier of the listing',
    example: '60d0fe4f5311236168a109cc',
  })
  _id: string;

  @ApiProperty({
    description: 'Timestamp when the price was last synced',
    example: '2023-06-15T08:21:34.567Z',
  })
  priceSyncedAt: Date;

  @ApiProperty({
    description: 'API Key ID used to create or fetch the listing',
    example: '60d0fe4f5311236168a109cb',
  })
  apiKey: string;

  @ApiProperty({
    description: 'Neighborhood class of the property',
    example: 'new-haven',
  })
  neighborhoodClass: string;

  @ApiProperty({
    description: 'City weight of the property',
    example: 0,
  })
  cityWeight: number;

  @ApiProperty({
    description: 'PriceLabs ID for the listing',
    example: '60d0fe4f5311236168a109ca',
  })
  pricelabsId: string;

  @ApiProperty({
    description: 'Unique identifier of the multiunit listing id',
    example: '60d0fe4f5311236168a109cb',
  })
  parentListingId: string;

  @ApiProperty({
    description: 'Unique identifier of the parent listing id',
    example: '60d0fe4f5311236168a109cb',
  })
  parentExternalId: string;

  @ApiProperty({
    description: 'Parent Listing data',
    type: ListingDto,
  })
  parentListing: ListingDto;

  @ApiProperty({
    description:
      'Channel from which this listing originates (e.g., "airbnb", "bookingcom")',
    example: 'airbnb',
  })
  channel: string;

  @ApiProperty({
    description:
      'Channel from which this listing originates (e.g., "hostaway", "rentals_united")',
    example: 'airbnb',
  })
  pms: string;

  @ApiProperty({
    description:
      'Unique identifier for the listing as provided by the external channel',
    example: 'airbnb12345',
  })
  externalListingId: string;

  @ApiProperty({
    description: 'Name of the listing',
    example: 'Cozy Apartment in Downtown',
    required: false,
  })
  name?: string;

  @ApiProperty({
    description: 'Detailed description of the listing',
    example: 'A cozy and spacious apartment located in the heart of the city.',
    required: false,
  })
  description?: string;

  @ApiProperty({
    description: 'Type of property (e.g., "entire_home", "private_room")',
    example: 'entire_home',
    required: false,
  })
  propertyType?: string;

  @ApiProperty({
    description: 'Type of unit (e.g., "MTL",  "MTL_CHILD", "SINGLE")',
    example: 'MTL',
    required: false,
  })
  typeOfUnit?: string;

  @ApiProperty({
    description: 'Address details of the property',
    type: AddressDto,
    required: false,
  })
  address?: AddressDto;

  @ApiProperty({
    description: 'Geographical latitude of the property',
    example: 40.7128,
    required: false,
  })
  latitude?: number;

  @ApiProperty({
    description: 'Geographical longitude of the property',
    example: -74.006,
    required: false,
  })
  longitude?: number;

  @ApiProperty({
    description: 'Price per night in the specified currency',
    example: 150,
    required: false,
  })
  pricePerNight?: number;

  @ApiProperty({
    description: 'Currency code (e.g., "USD", "EUR")',
    example: 'USD',
    required: false,
  })
  currency?: string;

  @ApiProperty({
    description: 'Maximum number of guests allowed',
    example: 4,
    required: false,
  })
  maxGuests?: number;

  @ApiProperty({
    description: 'Number of bedrooms in the property',
    example: 2,
    required: false,
  })
  bedrooms?: number;

  @ApiProperty({
    description: 'Number of beds available',
    example: 3,
    required: false,
  })
  beds?: number;

  @ApiProperty({
    description: 'Number of bathrooms in the property',
    example: 1.5,
    required: false,
  })
  bathrooms?: number;

  @ApiProperty({
    description: 'Array of image URLs showcasing the property',
    example: ['http://example.com/image1.jpg', 'http://example.com/image2.jpg'],
    required: false,
    type: [String],
  })
  images?: string[];

  @ApiProperty({
    description: 'List of amenities available at the property',
    example: ['WiFi', 'Air Conditioning', 'Washer'],
    required: false,
    type: [String],
  })
  amenities?: string[];

  @ApiProperty({
    description: 'Cancellation policy details',
    example: 'Free cancellation up to 24 hours before check-in.',
    required: false,
  })
  cancellationPolicy?: string;

  @ApiProperty({
    description: 'House rules for guests',
    example: 'No smoking and no pets allowed.',
    required: false,
  })
  houseRules?: string;

  @ApiProperty({
    description: 'Check-in time (24-hour format)',
    example: 15,
    required: false,
  })
  checkInTime?: number;

  @ApiProperty({
    description: 'Check-out time (24-hour format)',
    example: 12,
    required: false,
  })
  checkOutTime?: number;

  @ApiProperty({
    description: 'Minimum number of nights required for booking',
    example: 2,
    required: false,
  })
  minimumNights?: number;

  @ApiProperty({
    description: 'Maximum number of nights allowed for booking',
    example: 30,
    required: false,
  })
  maximumNights?: number;

  @ApiProperty({
    description: 'Indicates if the listing is instantly bookable',
    example: true,
    required: false,
  })
  instantBookable?: boolean;

  @ApiProperty({
    description: 'Average star rating of the property',
    example: 4.5,
    required: false,
  })
  starRating?: number;

  @ApiProperty({
    description: 'URL to the external listing page',
    example: 'https://airbnb.com/listing/12345',
    required: false,
  })
  externalListingUrls?: {
    source: string;
    url: string;
  }[];

  @ApiProperty({
    description: 'Timestamp when the listing was created',
    example: '2023-05-20T12:34:56.789Z',
    required: false,
  })
  createdAt?: Date;

  @ApiProperty({
    description: 'Timestamp when the listing was last updated',
    example: '2023-06-15T08:21:34.567Z',
    required: false,
  })
  updatedAt?: Date;
}

export class FindListingsDtoResponse {
  @ApiProperty({
    description: 'Array of listing data',
    type: [ListingDto],
  })
  data: ListingDto[];

  @ApiProperty({
    description: 'Total number of listings matching the criteria',
    example: 100,
  })
  total: number;

  @ApiProperty({
    description: 'Current page number',
    example: 1,
  })
  page: number;

  @ApiProperty({
    description: 'Number of listings per page',
    example: 10,
  })
  limit: number;

  @ApiProperty({
    description: 'Total number of pages available',
    example: 10,
  })
  totalPages: number;
}
