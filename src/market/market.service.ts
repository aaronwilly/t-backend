import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as moment from 'moment';

import {
  PricingParams,
  PricingParamsDocument,
} from './schemas/price-params.schema';
import {
  PricingSnapshot,
  PricingSnapshotDocument,
} from './schemas/pricing-snapshot.schema';
import { InjectModel } from '@nestjs/mongoose';
import mongoose, { Model } from 'mongoose';
import {
  DeletePricingDto,
  TriggerPricingDto,
  UpdatePricingBodyDto,
} from './dto/update-pricing-body-dto';
import {
  CreatePriceParamsDto,
  FindPricingParamsDto,
} from './dto/find-pricing-params.dto';
import {
  GetPricingSnapshotsDto,
  CreatePricingSnapshotDto,
  PricingSnapshotResponseDto,
  SnapshotType,
} from './dto/pricing-snapshot.dto';
import { ApikeyService } from 'src/apikey/apikey.service';
import { City, CityDocument } from 'src/pms/schemas/city.schema';
import { FindCitiesParamsDto, UpdateCityBodyDto } from './dto/find-cities.dto';
import { Listing, ListingDocument } from 'src/pms/schemas/listing.schema';
import { FindMultiCalendarDto } from './dto/find-multi-calendar.dto';
import { ReservationMelted } from 'src/pms/schemas/reservation-melted.schema';
import { kebabToTitleCase } from 'src/helpers/converters';
import {
  generateDateRange,
  getFirstDayOfMonth,
  getLastDayOfMonth,
  parseAsUTC,
} from 'src/utils/generateDates';
import { ApiKeyNames } from 'src/apikey/schemas/apikey.schema';
import { UsersService } from 'src/users/users.service';
import { Role } from 'src/auth/enums/role.enum';
import { User, UserDocument } from 'src/users/schemas/user.schema';
import { firstValueFrom, timeout } from 'rxjs';
import { HttpService } from '@nestjs/axios';
import { keys } from 'src/configs/keys';
import { RentalsUnitedService } from 'src/pms/connectorServices/rentalsUnited.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { GetFspPricingDto } from './dto/fsp-pricing.dto';
import { HyatusService } from 'src/pms/connectorServices/hyatus.service';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { stringToColor } from 'src/helpers/textToColor';

@Injectable()
export class MarketService {
  constructor(
    private apikeyService: ApikeyService,
    @Inject(forwardRef(() => UsersService))
    private userService: UsersService,
    @InjectModel(PricingParams.name, 'listings')
    private pricingParamsModel: Model<PricingParamsDocument>,
    @InjectModel(PricingSnapshot.name, 'listings')
    private pricingSnapshotModel: Model<PricingSnapshotDocument>,
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    @InjectModel(User.name, 'listings')
    private userModel: Model<UserDocument>,
    @InjectModel(City.name, 'listings')
    private cityModel: Model<CityDocument>,
    @InjectModel(ReservationMelted.name, 'listings')
    private reservationMeltedModel: Model<ReservationMelted>,
    private httpService: HttpService,
    private rentalsUnitedService: RentalsUnitedService,
    @Inject(forwardRef(() => NotificationsService))
    private notificationService: NotificationsService,
    private readonly hyatusService: HyatusService,
    @InjectDataSource() private dataSource: DataSource,
  ) {}

  async findPriceParams(query: FindPricingParamsDto, email?: string) {
    const {
      propertId,
      propertyIds: propPropertyIds,
      search,
      page = 1,
      limit = 10,
      filters,
    } = query;
    const skip = (page - 1) * limit;

    const propertyIds = (() => {
      if (!propPropertyIds) return [];

      // If it's already an object/array, return as is
      if (typeof propPropertyIds === 'object') {
        return propPropertyIds;
      }

      // If it's a string, try to parse it
      if (typeof propPropertyIds === 'string') {
        try {
          return JSON.parse(propPropertyIds);
        } catch (error) {
          console.warn('Failed to parse propPropertyIds:', error);
          return [];
        }
      }

      return [];
    })();

    const filtersData = filters ? JSON.parse(filters) : [];
    const owners = filtersData?.find((e) => e.id === 'owner')?.value;
    const cities = filtersData?.find((e) => e.id === 'city')?.value;
    const neighborhood = filtersData?.find(
      (e) => e.id === 'neighborhood',
    )?.value;

    const listingFilterPipeline: any = [
      {
        $project: {
          owner: 1,
          'address.city': 1,
          neighborhoodClass: 1,
          typeOfUnit: 1,
          externalListingId: 1,
          name: 1,
          propertyType: 1,
          clusterIds: 1,
        },
      },
    ]; // Initialize as empty array

    // Conditionally add owner filter if owners are selected
    listingFilterPipeline.push({
      $match: {
        ...(owners
          ? {
              owner: { $in: owners.map((e) => new mongoose.Types.ObjectId(e)) },
            }
          : {}),
        ...(cities
          ? {
              'address.city': {
                $in: cities,
              },
            }
          : {}),
        ...(neighborhood
          ? {
              neighborhoodClass: {
                $in: neighborhood,
              },
            }
          : {}),
        typeOfUnit: { $ne: 'MTL_CHILD' }, // Add this condition
      },
    });

    const matchQuery = {};

    if (propertId) {
      listingFilterPipeline.push({
        $match: {
          externalListingId: propertId,
        },
      });
    } else if (propertyIds?.length > 0) {
      listingFilterPipeline.push({
        $match: {
          externalListingId: {
            $in: propertyIds || [],
          },
        },
      });
    }
    // Add search functionality if needed
    if (search) {
      // Create a regex pattern that matches both spaces and underscores
      const flexibleSearch = search.replace(/\s+/g, '[\\s_]');

      matchQuery['$or'] = [
        { param: { $regex: flexibleSearch, $options: 'i' } },
        { pricing_param_class: { $regex: flexibleSearch, $options: 'i' } },
      ];
    }

    const pricingParams = await this.pricingParamsModel.aggregate([
      // Match stage to filter documents based on the query
      { $match: matchQuery },
      // First $lookup: Join with listings using neighborhoodClass
      {
        $lookup: {
          from: 'listings',
          localField: 'pricing_param_class',
          foreignField: 'neighborhoodClass',
          as: 'neighborhoodClassItems',
          ...(listingFilterPipeline.length > 0 && {
            pipeline: [...listingFilterPipeline],
          }),
        },
      },
      // Second $lookup: Join with listings using externalListingId
      {
        $lookup: {
          from: 'listings',
          localField: 'pricing_param_class',
          foreignField: 'externalListingId',
          as: 'listingIdItems',
          ...(listingFilterPipeline.length > 0 && {
            pipeline: [...listingFilterPipeline],
          }),
        },
      },
      // Third $lookup: Join with listings using cities
      {
        $lookup: {
          from: 'listings',
          localField: 'pricing_param_class',
          foreignField: 'address.city',
          as: 'cityItems',
          ...(listingFilterPipeline.length > 0 && {
            pipeline: [...listingFilterPipeline],
          }),
        },
      },
      // Fourth $lookup: Join with listings using propertyType
      {
        $lookup: {
          from: 'listings',
          localField: 'pricing_param_class',
          foreignField: 'propertyType',
          as: 'propertyTypeItems',
          ...(listingFilterPipeline.length > 0 && {
            pipeline: [...listingFilterPipeline],
          }),
        },
      },
      // Fifth $lookup: Join with listings using clusterIds
      {
        $lookup: {
          from: 'listings',
          let: {
            pricingParamClasses: {
              $cond: {
                if: { $isArray: '$pricing_param_class' },
                then: '$pricing_param_class',
                else: [{ $ifNull: ['$pricing_param_class', ''] }],
              },
            },
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $let: {
                    vars: {
                      clusterIdsArray: {
                        $cond: {
                          if: { $isArray: '$clusterIds' },
                          then: '$clusterIds',
                          else: [{ $ifNull: ['$clusterIds', ''] }],
                        },
                      },
                    },
                    in: {
                      $gt: [
                        {
                          $size: {
                            $setIntersection: [
                              '$$clusterIdsArray',
                              '$$pricingParamClasses',
                            ],
                          },
                        },
                        0,
                      ],
                    },
                  },
                },
              },
            },
            ...(listingFilterPipeline.length > 0 ? listingFilterPipeline : []),
          ],
          as: 'clusterItems',
        },
      },
      {
        $group: {
          _id: '$param', // Group by the `param` field
          pricing_param_classes: {
            $addToSet: {
              class: '$pricing_param_class',
              val: '$val', // Include `val` in the grouped data
              notes: '$notes',
            }, // Collect unique `pricing_param_class` and `val` values into an array
          },
          properties: {
            $push: {
              pricing_param_class: '$pricing_param_class',
              val: '$val', // Include `val` in the properties array
              neighborhoodClassItems: '$neighborhoodClassItems',
              listingIdItems: '$listingIdItems',
              cityItems: '$cityItems',
              propertyTypeItems: '$propertyTypeItems',
              clusterItems: '$clusterItems',
              notes: '$notes',
            },
          },
        },
      },
      {
        $project: {
          _id: 0, // Exclude the `_id` field from the output
          param: '$_id', // Rename `_id` back to `param`
          pricing_param_classes: 1, // Include the `pricing_param_classes` array
          notes: 1,
          properties: {
            $map: {
              input: '$pricing_param_classes',
              as: 'class',
              in: {
                $mergeObjects: [
                  {
                    $arrayElemAt: [
                      {
                        $filter: {
                          input: '$properties',
                          as: 'prop',
                          cond: {
                            $eq: [
                              '$$prop.pricing_param_class',
                              '$$class.class',
                            ],
                          },
                        },
                      },
                      0,
                    ],
                  },
                  { val: '$$class.val', notes: '$$class.notes' }, // Include `val` in the output
                ],
              },
            },
          }, // Reorder `properties` to match the order of `pricing_param_classes`
        },
      },
      // Sort the final output by `param`
      { $sort: { param: 1 } }, // 1 for ascending order, -1 for descending
      // Pagination stages
      ...(listingFilterPipeline.length > 0
        ? []
        : [{ $skip: Number(skip) }, { $limit: Number(limit) }]),
    ]);

    // Count total documents for pagination metadata
    const totalCount = await this.pricingParamsModel.countDocuments({
      pricing_param_class: 'gptpricing_default',
      ...matchQuery,
    });

    const finalMultiunitValues = pricingParams.map((e) => {
      return {
        ...e,
        properties: e.properties.reduce((acc, item) => {
          if (item.neighborhoodClassItems?.length > 0) {
            return {
              ...acc,
              neighborhoods: {
                ...acc.neighborhoods,
                [item.pricing_param_class]: {
                  value: item.val,
                  items: item.neighborhoodClassItems,
                },
              },
            };
          }
          if (item.listingIdItems?.length > 0) {
            return {
              ...acc,
              listings: {
                ...acc.listings,
                [item.pricing_param_class]: {
                  value: item.val,
                  items: item.listingIdItems,
                },
              },
            };
          }
          if (item.cityItems?.length > 0) {
            return {
              ...acc,
              cities: {
                ...acc.cities,
                [item.pricing_param_class]: {
                  value: item.val,
                  items: item.cityItems,
                },
              },
            };
          }
          if (item.propertyTypeItems?.length > 0) {
            return {
              ...acc,
              propertyTypes: {
                ...acc.propertyTypes,
                [item.pricing_param_class]: {
                  value: item.val,
                  items: item.propertyTypeItems,
                },
              },
            };
          }
          if (item.clusterItems?.length > 0) {
            return {
              ...acc,
              clusters: {
                ...acc.clusters,
                [item.pricing_param_class]: {
                  value: item.val,
                  items: item.clusterItems,
                },
              },
            };
          }
          if (item.pricing_param_class === 'gptpricing_default') {
            return {
              ...acc,
              default: {
                ['gptpricing_default']: {
                  value: item.val,
                  items: [],
                  notes: item.notes,
                },
              },
            };
          }
          return acc;
        }, {}),
      };
    });

    // If propertId is provided, flatten the data
    if (propertId) {
      // Helper function to get the first object value
      function getFirstObjValue(
        obj: Record<string, { value: string }>,
      ): string | undefined {
        const firstEntry = Object.values(obj)?.[0]; // Get the first object
        return firstEntry?.value; // Return its value
      }
      function getFirstObjKey(
        obj: Record<string, { value: string }>,
      ): string | undefined {
        const firstEntry = Object.keys(obj)?.[0]; // Get the first object
        return firstEntry;
      }
      const flatData = finalMultiunitValues.map((e) => {
        // Create allHierarchyData object with all available hierarchy levels
        const allHierarchyData = {
          ...(e?.properties?.listings && {
            listings: {
              value: getFirstObjValue(e?.properties?.listings),
              hierarchy: {
                level: 'Listing',
                name: getFirstObjKey(e?.properties?.listings),
              },
            },
          }),
          ...(e?.properties?.neighborhoods && {
            neighborhoods: {
              value: getFirstObjValue(e?.properties?.neighborhoods),
              hierarchy: {
                level: 'Neighborhood',
                name: getFirstObjKey(e?.properties?.neighborhoods),
              },
            },
          }),
          ...(e?.properties?.cities && {
            cities: {
              value: getFirstObjValue(e?.properties?.cities),
              hierarchy: {
                level: 'City',
                name: getFirstObjKey(e?.properties?.cities),
              },
            },
          }),
          ...(e?.properties?.clusters && {
            clusters: {
              value: getFirstObjValue(e?.properties?.clusters),
              hierarchy: {
                level: 'Cluster',
                name: getFirstObjKey(e?.properties?.clusters),
              },
            },
          }),
          ...(e?.properties?.propertyTypes && {
            propertyTypes: {
              value: getFirstObjValue(e?.properties?.propertyTypes),
              hierarchy: {
                level: 'Property Type',
                name: getFirstObjKey(e?.properties?.propertyTypes),
              },
            },
          }),
          ...(e?.properties?.default && {
            default: {
              value: getFirstObjValue(e?.properties?.default),
              hierarchy: {
                level: 'Default',
                name: getFirstObjKey(e?.properties?.default),
              },
            },
          }),
        };

        if (e?.properties?.listings) {
          return {
            [e.param]: {
              value: getFirstObjValue(e?.properties?.listings),
              hierarchy: {
                level: 'Listing',
                name: getFirstObjKey(e?.properties?.listings),
              },
              allHierarchyData,
            },
          };
        }
        if (e?.properties?.neighborhoods) {
          return {
            [e.param]: {
              value: getFirstObjValue(e?.properties?.neighborhoods),
              hierarchy: {
                level: 'Neighborhood',
                name: getFirstObjKey(e?.properties?.neighborhoods),
              },
              allHierarchyData,
            },
          };
        }
        if (e?.properties?.cities) {
          return {
            [e.param]: {
              value: getFirstObjValue(e?.properties?.cities),
              hierarchy: {
                level: 'City',
                name: getFirstObjKey(e?.properties?.cities),
              },
              allHierarchyData,
            },
          };
        }
        if (e?.properties?.clusters) {
          return {
            [e.param]: {
              value: getFirstObjValue(e?.properties?.clusters),
              hierarchy: {
                level: 'Cluster',
                name: getFirstObjKey(e?.properties?.clusters),
              },
              allHierarchyData,
            },
          };
        }
        if (e?.properties?.propertyTypes) {
          return {
            [e.param]: {
              value: getFirstObjValue(e?.properties?.propertyTypes),
              hierarchy: {
                level: 'Property Type',
                name: getFirstObjKey(e?.properties?.propertyTypes),
              },
              allHierarchyData,
            },
          };
        }
        return {
          [e.param]: {
            value: getFirstObjValue(e?.properties?.default),
            hierarchy: {
              level: 'Default',
              name: getFirstObjKey(e?.properties?.default),
            },
            allHierarchyData,
          },
        };
      });
      return {
        data: flatData,
      };
    }

    // Fetch distinct values in parallel
    const [distinctNeighborhood, distinctCities, usersFilters] =
      await Promise.all([
        this.findDistinctNeighborhood(email),
        this.findCities(email, { limit: Number.MAX_SAFE_INTEGER }),
        this.userModel.find(),
      ]);

    const queryFilters = [
      {
        key: 'neighborhood',
        title: 'Neighborhood',
        type: 'multiselect',
        options: [
          ...distinctNeighborhood.map((e) => ({
            label: kebabToTitleCase(e),
            value: e,
          })),
        ],
      },
      {
        key: 'city',
        title: 'City',
        type: 'multiselect',
        options: [
          ...distinctCities?.data?.map((e) => ({
            label: e.city,
            value: e.city,
          })),
        ],
      },
      {
        key: 'owner',
        title: 'Users',
        type: 'multiselect',
        options: [
          ...usersFilters.map((e) => {
            return {
              label: `${e.username} (${e.email})`,
              value: e._id,
            };
          }),
        ],
      },
      {
        key: 'asyncSelectProperty',
        title: 'Property',
        type: 'asyncSelectProperty',
      },
    ];

    return {
      data: finalMultiunitValues,
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit),
      filters: queryFilters,
    };
  }

  async getMultiUnitCalendar(email: string, query: FindMultiCalendarDto) {
    // // Fetch user by email
    const user = await this.userService.findUserByEmail({
      email,
    });
    const isAdmin = user.role == Role.Admin;

    const { propertyId, search, filters, filtersOnly = false } = query;
    const filtersData = JSON.parse(filters);

    const building = filtersData?.find((e) => e.id === 'building')?.value;

    // Check active PMS
    const owners = filtersData?.find((e) => e.id === 'owner')?.value;
    const activePms = await this.apikeyService.activePms(
      isAdmin ? (owners ? owners : email) : email,
      owners,
    );
    const reservationProjection = getReservationProjection(
      query.reservationProjection,
    );
    if (!activePms) {
      throw new NotFoundException('Please activate a PMS first');
    }

    // [ { id: 'reservationStatus', value: [ 'confirmed' ] } ]
    const dateRange = filtersData?.find((e) => e.id === 'dateRange')?.value;
    const cities = filtersData?.find((e) => e.id === 'city')?.value;
    const clusterIds = filtersData?.find((e) => e.id === 'clusterId')?.value;
    const pms = filtersData?.find((e) => e.id === 'pms')?.value;
    const neighborhood = filtersData?.find(
      (e) => e.id === 'neighborhood',
    )?.value;
    const multiunit = filtersData?.find((e) => e.id === 'multiunit')?.value;
    const asyncSelectProperty = filtersData?.find(
      (e) => e.id === 'asyncSelectProperty',
    )?.value;
    const active = filtersData?.find((e) => e.id === 'active')?.value;
    const isListed = filtersData?.find((e) => e.id === 'isListed')?.value;
    const sortByOccupancy = filtersData?.find(
      (e) => e.id === 'sortByOccupancy',
    )?.value;
    const viewMode = query.viewMode || 'monthly';
    const isUnitViewMode = viewMode === 'unit';
    const isMonthlyMultiUnitViewMode = viewMode === 'monthly-multiunit';

    const currentYear = new Date().getUTCFullYear();
    const currentMonth = new Date().getUTCMonth(); // March (2-based index)

    // Start date: First day of February
    const startDate = new Date(
      Date.UTC(currentYear, currentMonth - 1, 1, 0, 0, 0),
    );

    // End date: Last day of April
    const endDate = new Date(
      Date.UTC(currentYear, currentMonth + 2, 0, 23, 59, 59),
    );

    const start = isUnitViewMode
      ? parseAsUTC(dateRange?.from || startDate)
      : getFirstDayOfMonth(parseAsUTC(dateRange?.from || startDate));
    const end = isUnitViewMode
      ? parseAsUTC(dateRange?.to || endDate)
      : getLastDayOfMonth(parseAsUTC(dateRange?.to || endDate));

    // Fetch distinct values in parallel for filters
    const [
      distinctNeighborhood,
      distinctCities,
      distinctMultiUnits,
      uniqueClusterIds,
      distinctBuildingNames,
    ] = await Promise.all([
      this.findDistinctNeighborhood(email),
      this.findCities(email, { limit: Number.MAX_SAFE_INTEGER }),
      this.listingModel
        .find(
          {
            apiKey: { $in: activePms.map((e) => e._id) },
            typeOfUnit: 'MTL',
            isListed: true,
          },
          { externalListingId: 1, name: 1, buildingName: 1, 'address.city': 1 },
        )
        .exec(),
      this.listingModel
        .distinct('clusterId', {
          owner: { $in: activePms.map((e) => e.owner) },
        })
        .exec(),
      this.findDistinctBuildingNames(email),
    ]);

    let usersFilters = [];
    if (isAdmin) {
      usersFilters = await this.userModel.find();
    }

    const queryFilters = [
      {
        key: 'dateRange',
        title: 'Select Date Range',
        type: 'date',
        defaultValue: {
          from: start.toISOString().split('T')[0],
          to: end.toISOString().split('T')[0],
        },
      },
      {
        key: 'asyncSelectProperty',
        title: 'Property',
        type: 'asyncSelectProperty',
      },
      {
        key: 'multiunit',
        title: 'Multiunit',
        type: 'multiselect',
        options: [
          ...distinctMultiUnits.map((e) => ({
            label: `[${e.externalListingId}] ${e.name} - ${e.buildingName}${e.address?.city ? ' (' + e.address.city + ')' : ''}`,
            value: e.externalListingId,
          })),
        ],
      },
      {
        key: 'building',
        title: 'Building',
        type: 'multiselect',
        options: [
          ...distinctBuildingNames.map((b) => ({ label: b, value: b })),
        ],
      },
      {
        key: 'neighborhood',
        title: 'Neighborhood',
        type: 'multiselect',
        options: [
          ...distinctNeighborhood.map((e) => ({
            label: kebabToTitleCase(e),
            value: e,
          })),
        ],
      },
      {
        key: 'city',
        title: 'City',
        type: 'multiselect',
        options: [
          ...distinctCities?.data?.map((e) => ({
            label: e.city,
            value: e.city,
          })),
        ],
      },
      {
        key: 'active',
        title: 'Active',
        type: 'multiselect',
        options: [
          { label: 'Yes', value: true },
          { label: 'No', value: false },
        ],
      },
      {
        key: 'isListed',
        title: 'Listed',
        type: 'multiselect',
        options: [
          { label: 'Yes', value: true },
          { label: 'No', value: false },
        ],
      },
      {
        key: 'clusterId',
        title: 'Clusters',
        type: 'multiselect',
        options: [
          ...uniqueClusterIds
            .filter((e) => e != null) // Exclude null/undefined
            .sort((a, b) => Number(a) - Number(b)) // Sort alphabetically
            .map((e) => {
              return {
                label: e,
                value: e,
              };
            }),
        ],
      },
      {
        key: 'pms',
        title: 'PMS',
        type: 'multiselect',
        options: [
          { label: 'Guesty', value: ApiKeyNames.Guesty },
          { label: 'Hostaway', value: ApiKeyNames.Hostaway },
          { label: 'Rentals United', value: ApiKeyNames.RentalsUnited },
        ],
      },
      ...(isUnitViewMode
        ? [
            {
              key: 'sortByOccupancy',
              title: 'Occupancy',
              type: 'select',
              options: [
                { label: 'Ascending', value: -1 },
                { label: 'Descending', value: 1 },
              ],
            },
          ]
        : [{}]),
      ...(isAdmin
        ? [
            {
              key: 'owner',
              title: 'Users',
              type: 'multiselect',
              options: [
                ...usersFilters.map((e: UserDocument) => {
                  return {
                    label: `${e.username} (${e.email})`,
                    value: e._id,
                  };
                }),
              ],
            },
          ]
        : [{}]),
    ];

    // If filtersOnly is true, return only the filters without executing the main aggregation
    if (filtersOnly) {
      return {
        data: [],
        filters: queryFilters,
      };
    }

    // All listings thats needs to be filtered
    const allPropertyIds = [];
    const allProperties = [];

    // Add city filter logic here

    // Build match filter
    const matchFilter: any = {
      owner: { $in: activePms.map((e) => e.owner) },
      apiKey: { $in: activePms.map((e) => e._id) },
      date: { $gte: start, $lte: end },
    };

    const unitFilters = [];

    if (propertyId) {
      matchFilter.propertyId = propertyId;
    }

    if (active || isListed) {
      if (active) {
        unitFilters.push({
          $or: active?.map((e) => ({ active: e })),
        });
      }
      if (isListed) {
        unitFilters.push({
          $or: isListed?.map((e) => ({ isListed: e })),
        });
      }
    }

    const internalPropertIds = [];
    if (multiunit) {
      const multiUnits = await this.listingModel.aggregate([
        {
          $match: {
            apiKey: {
              $in: activePms.map((e) => e._id),
            },
            typeOfUnit: 'MTL',
            ...(cities
              ? {
                  'address.city': { $in: cities },
                }
              : {}),
          },
        },
        {
          $project: {
            externalListingId: 1,
          },
        },
        {
          $lookup: {
            from: 'listings', // Ensure this matches your MongoDB collection name
            localField: 'externalListingId',
            foreignField: 'parentListingId',
            as: 'childListings',
            pipeline: [
              {
                $project: {
                  externalListingId: 1,
                },
              },
            ],
          },
        },
      ]);
      function findLinkedProperty(propertyId: string): any {
        const linkedUnit = multiUnits.find(
          (unit) => unit.externalListingId === propertyId,
        );

        if (linkedUnit) {
          // If linkedUnit is found, create an $or query with linkedUnit and its childListings
          const linkedProperties = [
            linkedUnit.externalListingId,
            ...linkedUnit.childListings.map((child) => child.externalListingId),
          ];

          return linkedProperties;
        }

        return [propertyId];
      }
      internalPropertIds.push(
        ...multiunit.flatMap((e) => findLinkedProperty(e)),
      );
    } else if (asyncSelectProperty) {
      const listings = await this.listingModel.find(
        {
          externalListingId: { $in: asyncSelectProperty },
        },
        {
          externalListingId: 1,
        },
      );
      internalPropertIds.push(...listings.map((e) => e.externalListingId));
    }

    // Find all listings with the selected cities
    const filter = {
      ...(cities ? { 'address.city': { $in: cities } } : {}),
      ...(neighborhood ? { neighborhoodClass: { $in: neighborhood } } : {}),
      ...(building ? { buildingName: { $in: building } } : {}),
      ...(internalPropertIds.length > 0
        ? {
            externalListingId: {
              $in:
                asyncSelectProperty?.length > 0
                  ? internalPropertIds.filter((id) =>
                      asyncSelectProperty.includes(id),
                    )
                  : internalPropertIds,
            },
          }
        : {}),
      ...(pms ? { pms: { $in: pms } } : {}),
      ...(clusterIds ? { clusterId: { $in: clusterIds } } : {}),
      apiKey: { $in: activePms.map((e) => e._id) },
      ...(unitFilters?.length > 0 ? { $and: unitFilters } : {}), // Fixed empty $and issue
    };

    const filteredListingsPromise = this.listingModel
      .find(
        filter,
        { externalListingId: 1, parentListingId: 1 }, // Include parentListingId in projection
      )
      .sort({ parentListingId: 1 }); // Ascending sort (use -1 for descendi

    const searchListingsPromise = search
      ? this.listingModel
          .find(
            {
              externalListingId: { $regex: search, $options: 'i' },
            },
            { externalListingId: 1 },
          )
          .exec()
      : Promise.resolve([]);
    const [filteredListings, searchListings] = await Promise.all([
      filteredListingsPromise,
      searchListingsPromise,
    ]);

    allPropertyIds.push(...searchListings.map((e) => e.externalListingId));
    allPropertyIds.push(...filteredListings.map((e) => e.externalListingId));
    allProperties.push(...searchListings);
    allProperties.push(...filteredListings);

    function findParentListingId(externalListingId: string) {
      const foundItem = allProperties.find(
        (item) => item.externalListingId === externalListingId,
      );
      return foundItem ? foundItem.parentListingId : null; // Return null if not found
    }

    // If some listings found, add them to the match filter
    matchFilter.linkedVacantPropertyId = { $in: allPropertyIds };

    // Aggregation pipeline
    const pipeline: any = [
      { $match: matchFilter },
      {
        $lookup: {
          from: 'reservations', // The name of the Reservation collection
          localField: 'reservation', // The field in ReservationMelted that references Reservation
          foreignField: '_id', // The field in Reservation that matches the reference
          pipeline: [
            {
              $project: {
                channel: 1,
                afterFeesNightly: 1,
                numberOfGuests: 1,
                lengthOfStay: 1,
                // FIX 1: Truncate dates to day boundary
                leadTime: {
                  $ifNull: [
                    {
                      $subtract: [
                        {
                          $floor: {
                            $divide: [{ $toLong: '$checkInDate' }, 86400000],
                          },
                        },
                        {
                          $floor: {
                            $divide: [
                              { $toLong: '$reservationCreatedAt' },
                              86400000,
                            ],
                          },
                        },
                      ],
                    },
                    0,
                  ],
                },
                ...reservationProjection,
              },
            },
          ],
          as: 'reservationDetails', // The name of the array field that will contain the joined documents
        },
      },
      {
        $unwind: {
          path: '$reservationDetails',
          preserveNullAndEmptyArrays: true, // Preserve documents without matching reservations
        },
      },
      {
        $lookup: {
          from: 'reservations', // The name of the Reservation collection
          localField: 'manualBlockReservation', // The field in ReservationMelted that references Reservation
          foreignField: '_id', // The field in Reservation that matches the reference
          pipeline: [
            {
              $project: {
                channel: 1,
                afterFeesNightly: 1,
                numberOfGuests: 1,
                lengthOfStay: 1,
                // FIX 2: Apply same logic to manual block reservations
                leadTime: {
                  $ifNull: [
                    {
                      $subtract: [
                        {
                          $floor: {
                            $divide: [{ $toLong: '$checkInDate' }, 86400000],
                          },
                        },
                        {
                          $floor: {
                            $divide: [
                              { $toLong: '$reservationCreatedAt' },
                              86400000,
                            ],
                          },
                        },
                      ],
                    },
                    0,
                  ],
                },
                ...reservationProjection,
              },
            },
          ],
          as: 'manualBlockReservationDetails', // The name of the array field that will contain the joined documents
        },
      },
      {
        $unwind: {
          path: '$manualBlockReservationDetails',
          preserveNullAndEmptyArrays: true, // Preserve documents without matching reservations
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$date' }, // Group by date
          },
          vacant: {
            $sum: { $cond: [{ $eq: ['$status', 'vacant'] }, 1, 0] }, // Count vacant status
          },
          reserved: {
            $sum: { $cond: [{ $eq: ['$status', 'reserved'] }, 1, 0] }, // Count reserved status
          },
          total: { $sum: 1 }, // Total count of records
          reservations: {
            $push: {
              $cond: [
                { $ifNull: ['$reservationDetails', false] }, // Check if reservationDetails exists
                '$reservationDetails', // Include reservation details if they exist
                null, // Otherwise, include null
              ],
            },
          }, // Collect all reservation details into an array
          manualBlockReservations: {
            $push: {
              $cond: [
                { $ifNull: ['$manualBlockReservationDetails', false] }, // Check if manualBlockReservationDetails exists
                '$manualBlockReservationDetails', // Include reservation details if they exist
                null, // Otherwise, include null
              ],
            },
          }, // Collect all reservation details into an array
        },
      },
      {
        $project: {
          _id: 0,
          date: '$_id',
          vacant: 1,
          reserved: 1,
          total: 1,
          reservations: 1, // Include the reservations array in the output
          manualBlockReservations: 1,
        },
      },
      { $sort: { date: 1 } }, // Sort by date
    ];
    const page = query.page ? query.page : 1; // ⭐ Extract page number, default to 1
    const limit = query.limit ? query.limit : 15; // ⭐ Extract limit, default to 10

    const unitModePipeline = (page, limit) => [
      { $match: matchFilter },
      {
        $addFields: {
          order: {
            $indexOfArray: [
              matchFilter.linkedVacantPropertyId?.['$in'] || [],
              '$linkedVacantPropertyId',
            ],
          },
        },
      },
      {
        $group: {
          _id: '$linkedVacantPropertyId',
          order: { $first: '$order' }, // Preserve the order field
          dates: {
            $push: {
              date: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
              status: '$status',
              reservation: '$reservation',
              manualBlockReservation: '$manualBlockReservation',
            },
          },
          reservationCount: {
            $sum: {
              $cond: [
                {
                  $or: [
                    { $ifNull: ['$reservation', false] },
                    { $ifNull: ['$manualBlockReservation', false] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
      {
        $lookup: {
          from: 'listings', // Name of the collection to join
          localField: '_id', // Field in the current collection
          foreignField: 'externalListingId', // Field in the listings collection
          as: 'listing', // Output array
          pipeline: [
            {
              $project: {
                _id: 0,
                name: 1,
                images: 1,
                pms: 1,
                parentListingId: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: { path: '$listing', preserveNullAndEmptyArrays: true }, // Ensure we don't lose documents if no match is found
      },
      {
        $lookup: {
          from: 'reservations', // Name of the reservations collection
          localField: 'dates.reservation', // Field in the current collection
          foreignField: '_id', // Field in the reservations collection
          as: 'reservationDetails', // Output array
          pipeline: [
            {
              $project: {
                _id: 1,
                checkInDate: 1,
                checkOutDate: 1,
                channel: 1,
                guestFirstName: 1,
                guestLastName: 1,
                afterFees: 1,
                afterFeesNightly: 1,
                isFriendsFamily: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: 'reservations', // Name of the reservations collection
          localField: 'dates.manualBlockReservation', // Field in the current collection
          foreignField: '_id', // Field in the reservations collection
          as: 'blockReservationDetails', // Output array
          pipeline: [
            {
              $project: {
                _id: 1,
                checkInDate: 1,
                checkOutDate: 1,
                channel: 1,
                guestFirstName: 1,
                guestLastName: 1,
                afterFees: 1,
                afterFeesNightly: 1,
              },
            },
          ],
        },
      },

      {
        $project: {
          _id: 0,
          order: 1, // Include order in projection
          propertyId: '$_id',
          listingInfo: {
            name: '$listing.name',
            image: {
              $first: '$listing.images',
            },
            pms: '$listing.pms',
            parentListingId: '$listing.parentListingId',
          },
          dates: {
            $map: {
              input: '$dates',
              as: 'date',
              in: {
                date: '$$date.date',
                status: '$$date.status',
                reservation: {
                  $arrayElemAt: [
                    {
                      $filter: {
                        input: '$reservationDetails',
                        as: 'res',
                        cond: { $eq: ['$$res._id', '$$date.reservation'] },
                      },
                    },
                    0,
                  ],
                },
                blockReservation: {
                  $arrayElemAt: [
                    {
                      $filter: {
                        input: '$blockReservationDetails',
                        as: 'res',
                        cond: {
                          $eq: ['$$res._id', '$$date.manualBlockReservation'],
                        },
                      },
                    },
                    0,
                  ],
                },
              },
            },
          },
          reservationCount: 1,
        },
      },
      // Sort by original array position first, then by reservationCount
      { $sort: { order: 1, reservationCount: sortByOccupancy } },
      // Remove temporary order field before output
      { $project: { order: 0 } },
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        },
      },
    ];

    // Execute aggregation
    const results = (await this.reservationMeltedModel.aggregate(
      isUnitViewMode ? unitModePipeline(Number(page), Number(limit)) : pipeline,
    )) as unknown as any;

    if (isUnitViewMode) {
      // Generate the full date range
      const dateRange = generateDateRange(start, end);
      return {
        data: results[0]?.data?.map((property) => {
          const datesWithStatus = dateRange.map((date) => {
            const existingDate = property.dates.find((d) => d.date === date);
            return {
              date: new Date(date).toDateString(),
              status: existingDate ? existingDate.status : 'unavailable', // Default status for missing dates
              reservation: existingDate?.reservation || null,
              blockReservation: existingDate?.blockReservation || null,
            };
          });

          return {
            propertyId: property.propertyId,
            dates: datesWithStatus,
            listingInfo: {
              ...property.listingInfo,
              bgColor: stringToColor(property.listingInfo.parentListingId),
            },
          };
        }),
        totalPages: Math.ceil(results[0]?.metadata[0]?.total / limit),
        filters: queryFilters,
      };
    }

    if (isMonthlyMultiUnitViewMode) {
      const monthlyMultiUnitPipeline = (page, limit) => [
        { $match: matchFilter },
        // Add reservation lookups FIRST
        {
          $lookup: {
            from: 'reservations',
            localField: 'reservation',
            foreignField: '_id',
            pipeline: [
              {
                $project: {
                  ...reservationProjection,
                },
              },
            ],
            as: 'reservationDetails',
          },
        },
        {
          $unwind: {
            path: '$reservationDetails',
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $lookup: {
            from: 'reservations',
            localField: 'manualBlockReservation',
            foreignField: '_id',
            pipeline: [
              {
                $project: {
                  ...reservationProjection,
                },
              },
            ],
            as: 'manualBlockReservationDetails',
          },
        },
        {
          $unwind: {
            path: '$manualBlockReservationDetails',
            preserveNullAndEmptyArrays: true,
          },
        },
        // Then continue with existing pipeline
        {
          $lookup: {
            from: 'listings',
            localField: 'linkedVacantPropertyId',
            foreignField: 'externalListingId',
            pipeline: [
              {
                $project: {
                  _id: 0,
                  externalListingId: 1,
                  parentListingId: 1,
                  name: 1,
                  typeOfUnit: 1,
                },
              },
            ],
            as: 'unitListing',
          },
        },
        {
          $unwind: {
            path: '$unitListing',
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $addFields: {
            parentUnitId: {
              $cond: [
                { $ne: ['$unitListing.parentListingId', null] },
                '$unitListing.parentListingId',
                {
                  $cond: [
                    {
                      $eq: ['$unitListing.typeOfUnit', 'MTL'],
                    },
                    '$unitListing.externalListingId',
                    null,
                  ],
                },
              ],
            },
          },
        },
        {
          $lookup: {
            from: 'listings',
            let: { parentId: '$parentUnitId' },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $eq: ['$externalListingId', '$$parentId'],
                  },
                },
              },
              { $project: { name: 1 } },
            ],
            as: 'parentUnit',
          },
        },
        {
          $unwind: {
            path: '$parentUnit',
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $group: {
            _id: {
              parentUnitId: '$parentUnitId',
              month: {
                $dateToString: {
                  format: '%Y-%m',
                  date: '$date',
                },
              },
              date: {
                $dateToString: {
                  format: '%Y-%m-%d',
                  date: '$date',
                },
              },
            },
            parentUnitName: { $first: '$parentUnit.name' },
            vacant: {
              $sum: {
                $cond: [{ $eq: ['$status', 'vacant'] }, 1, 0],
              },
            },
            reserved: {
              $sum: {
                $cond: [{ $eq: ['$status', 'reserved'] }, 1, 0],
              },
            },
            total: { $sum: 1 },
            totalRevenue: {
              $sum: {
                $add: [
                  {
                    $ifNull: ['$reservationDetails.afterFeesNightly', 0],
                  },
                  {
                    $ifNull: [
                      '$manualBlockReservationDetails.afterFeesNightly',
                      0,
                    ],
                  },
                ],
              },
            },
            reservations: {
              $push: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$status', 'reserved'] },
                      {
                        $ne: ['$reservationDetails', null],
                      },
                    ],
                  },
                  '$reservationDetails',
                  null,
                ],
              },
            },
            blockReservations: {
              $push: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$status', 'reserved'] },
                      {
                        $ne: ['$manualBlockReservationDetails', null],
                      },
                    ],
                  },
                  '$manualBlockReservationDetails',
                  null,
                ],
              },
            },
          },
        },
        {
          $group: {
            _id: {
              parentUnitId: '$_id.parentUnitId',
              month: '$_id.month',
            },
            parentUnitName: { $first: '$parentUnitName' },
            days: {
              $push: {
                date: '$_id.date',
                vacant: '$vacant',
                reserved: '$reserved',
                total: '$total',
                totalRevenue: '$totalRevenue',
                reservations: {
                  $filter: {
                    input: '$reservations',
                    as: 'res',
                    cond: { $ne: ['$$res', null] },
                  },
                },
                blockReservations: {
                  $filter: {
                    input: '$blockReservations',
                    as: 'res',
                    cond: { $ne: ['$$res', null] },
                  },
                },
              },
            },
            totalVacant: { $sum: '$vacant' },
            totalReserved: { $sum: '$reserved' },
            totalRevenue: { $sum: '$totalRevenue' },
          },
        },
        {
          $group: {
            _id: '$_id.parentUnitId',
            parentUnitName: { $first: '$parentUnitName' },
            months: {
              $push: {
                month: '$_id.month',
                days: '$days',
                vacant: '$totalVacant',
                reserved: '$totalReserved',
                totalRevenue: '$totalRevenue',
              },
            },
          },
        },
        {
          $project: {
            _id: 0,
            parentUnitId: '$_id',
            parentUnitName: 1,
            months: 1,
          },
        },
        { $sort: { parentUnitName: 1 } },
        {
          $facet: {
            metadata: [{ $count: 'total' }],
            data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          },
        },
      ];

      const results = await this.reservationMeltedModel.aggregate(
        // @ts-expect-error - Ignore sort
        monthlyMultiUnitPipeline(Number(page), Number(limit)),
      );

      // Process and sort the results
      const processedData = (results[0]?.data || []).map((parentUnit) => {
        // Sort months chronologically (YYYY-MM)
        const sortedMonths = parentUnit.months
          .map((month) => {
            // Sort days within the month (YYYY-MM-DD)
            const sortedDays = [...month.days].sort((a, b) =>
              a.date.localeCompare(b.date),
            );

            return {
              ...month,
              days: sortedDays.map((day) => ({
                ...day,
                reservations:
                  day.reservations?.filter(Boolean).map((e) => ({
                    ...e,
                    ...(e?.propertyId
                      ? { multiunitId: findParentListingId(e.propertyId) }
                      : {}),
                  })) || [],
                blockReservations:
                  day.blockReservations?.filter(Boolean).map((e) => ({
                    ...e,
                    ...(e?.propertyId
                      ? { multiunitId: findParentListingId(e.propertyId) }
                      : {}),
                  })) || [],
              })),
            };
          })
          .sort((a, b) => a.month.localeCompare(b.month));

        return {
          ...parentUnit,
          months: sortedMonths,
        };
      });

      return {
        data: processedData,
        totalPages: Math.ceil((results[0]?.metadata[0]?.total || 0) / limit),
        filters: queryFilters,
        allProperties,
      };
    }

    // Generate all dates in the range
    const allDates: string[] = [];
    const currentDate = new Date(start);
    const endDateObj = new Date(end);

    while (currentDate <= endDateObj) {
      allDates.push(currentDate.toISOString().split('T')[0]);
      currentDate.setDate(currentDate.getDate() + 1);
    }

    // Merge results with all dates
    const resultsMap = new Map(
      results.map((entry) => [entry.date, entry]),
    ) as any;
    const mergedResults = allDates.map((date) => ({
      date,
      vacant: resultsMap.get(date)?.vacant || 0,
      reserved: resultsMap.get(date)?.reserved || 0,
      total: resultsMap.get(date)?.total || 0,
      reservations:
        (resultsMap.get(date)?.reservations &&
          resultsMap.get(date)?.reservations?.length > 0 &&
          resultsMap
            .get(date)
            ?.reservations?.filter(Boolean)
            .map((e) => ({
              ...e,
              ...(e?.propertyId
                ? { multiunitId: findParentListingId(e.propertyId) }
                : {}),
            }))) ||
        [],
      blockReservations:
        (resultsMap.get(date)?.manualBlockReservations &&
          resultsMap.get(date)?.manualBlockReservations?.length > 0 &&
          resultsMap
            .get(date)
            ?.manualBlockReservations?.filter(Boolean)
            .map((e) => ({
              ...e,
              ...(e?.propertyId
                ? { multiunitId: findParentListingId(e.propertyId) }
                : {}),
            }))) ||
        [],
    }));

    // Paginate
    function groupDataByMonth(
      data: { date: string; vacant: number; reserved: number; total: number }[],
    ) {
      const grouped = data.reduce(
        (acc, entry) => {
          // Parse the date in UTC mode to avoid time zone issues
          const date = new Date(entry.date + 'T00:00:00Z'); // Force UTC
          const monthName = date.toLocaleString('en-US', {
            month: 'long',
            timeZone: 'UTC',
          });
          const year = date.getUTCFullYear();
          const key = `${monthName} ${year}`;
          if (!acc[key]) {
            acc[key] = [];
          }
          acc[key].push(entry);
          return acc;
        },
        {} as Record<string, typeof data>,
      );

      // Sort the grouped data by the earliest date in each month
      return Object.entries(grouped)
        .sort(([aKey], [bKey]) => {
          const aDate = new Date(grouped[aKey][0].date + 'T00:00:00Z'); // Force UTC
          const bDate = new Date(grouped[bKey][0].date + 'T00:00:00Z'); // Force UTC
          return aDate.getTime() - bDate.getTime();
        })
        .map(([key, values]) => ({ month: key, data: values }));
    }

    return {
      data: groupDataByMonth(mergedResults),
      total: mergedResults.length,
      filters: queryFilters,
      allProperties,
    };
  }

  async addPricingParams(email: string, query: CreatePriceParamsDto) {
    const { param, paramClass, val } = query;

    // Check if the combination of param and paramClass already exists
    const existingParam = await this.pricingParamsModel.findOne({
      param,
      pricing_param_class: paramClass,
    });

    if (existingParam) {
      throw new ConflictException(
        'The combination of param and paramClass already exists.',
      );
    }

    // Create a new pricing parameter
    const newPricingParam = new this.pricingParamsModel({
      param,
      pricing_param_class: paramClass,
      val,
      notes: null, // Assuming notes are optional and can be null
    });

    // Save the new pricing parameter to the database
    await newPricingParam.save();

    return newPricingParam;
  }

  async findDistinctNeighborhood(email: string) {
    const user = await this.userService.findUserByEmail({
      email,
    });
    const isAdmin = user.role == Role.Admin;

    const distinctNeighborhoods = await this.listingModel.distinct(
      'neighborhoodClass',
      {
        ...(isAdmin
          ? {}
          : {
              apiKey: await this.apikeyService.activePms(email),
            }),
      },
    );
    const filteredArr = distinctNeighborhoods.filter(Boolean);
    return filteredArr;
  }

  async findDistinctPropertyType(email: string) {
    const user = await this.userService.findUserByEmail({
      email,
    });
    const isAdmin = user.role == Role.Admin;

    const distinctPropertyTypes = await this.listingModel.distinct(
      'propertyType',
      {
        ...(isAdmin
          ? {}
          : {
              apiKey: await this.apikeyService.activePms(email),
            }),
      },
    );
    const filteredArr = distinctPropertyTypes.filter(Boolean);
    return filteredArr;
  }

  async findDistinctParams() {
    const distinctParams = await this.pricingParamsModel.find(
      { pricing_param_class: 'gptpricing_default' },
      {
        param: 1,
      },
    );
    return distinctParams.map((e) => e.param);
  }

  async findCities(email: string, query: FindCitiesParamsDto) {
    const user = await this.userService.findUserByEmail({
      email,
    });
    const isAdmin = user.role == Role.Admin;
    const activePms = await this.apikeyService.activePms(email);

    if (!activePms) {
      throw new NotFoundException('Please add or activate a PMS first');
    }

    const { search, page = 1, limit = 10 } = query;

    const filter: any = {
      ...(isAdmin
        ? {}
        : {
            apiKey: activePms,
          }),
    };

    if (search) {
      filter.$or = [{ city: { $regex: search, $options: 'i' } }];
    }

    const skip = (page - 1) * limit;

    // First get all matching cities to process uniqueness
    const allCities = await this.cityModel.find(filter).lean().exec();

    // Deduplicate by city name
    const uniqueCitiesMap = new Map();
    allCities.forEach((city) => {
      if (!uniqueCitiesMap.has(city.city)) {
        uniqueCitiesMap.set(city.city, city);
      }
    });

    const uniqueCities = Array.from(uniqueCitiesMap.values());
    const total = uniqueCities.length;

    // Apply pagination to the deduplicated results
    const paginatedResults = uniqueCities.slice(skip, skip + limit);

    const totalPages = Math.ceil(total / limit);

    return {
      data: paginatedResults,
      total,
      page,
      limit,
      totalPages,
    };
  }

  async findDistinctBuildingNames(email: string) {
    const user = await this.userService.findUserByEmail({ email });
    const isAdmin = user.role == Role.Admin;
    const filter: any = {
      typeOfUnit: { $in: ['MTL_CHILD', 'MTL'] },
      isListed: true,
      ...(isAdmin ? {} : { apiKey: await this.apikeyService.activePms(email) }),
    };
    const buildingNamesRaw = await this.listingModel.distinct(
      'buildingName',
      filter,
    );
    const buildingNames = (buildingNamesRaw as string[]).filter(
      (b) => b && b.trim(),
    );
    return buildingNames;
  }

  async findAllBuildings(query: {
    page?: number;
    limit?: number;
    search?: string;
    city?: string;
    propertyType?: string;
  }) {
    const { page = 1, limit = 10, search, city, propertyType } = query;
    const pageNum = Number(page);
    const limitNum = Number(limit);
    const skip = (pageNum - 1) * limitNum;

    // Build WHERE clause
    let whereClause = 'WHERE 1=1';
    const params: any[] = [];

    if (search) {
      whereClause +=
        ' AND (building_name LIKE ? OR nickname LIKE ? OR building_address LIKE ?)';
      const searchParam = `%${search}%`;
      params.push(searchParam, searchParam, searchParam);
    }

    if (city) {
      whereClause += ' AND city = ?';
      params.push(city);
    }

    if (propertyType) {
      whereClause += ' AND property_type = ?';
      params.push(propertyType);
    }

    // Get total count
    const countQuery = `SELECT COUNT(*) as total FROM buildings ${whereClause}`;
    const countResult = await this.dataSource.query(countQuery, params);
    const total = countResult[0].total;

    // Get buildings with pagination
    const buildingsQuery = `
      SELECT 
        building_id,
        building_name,
        property_type,
        city,
        google_maps_url,
        building_address,
        nickname,
        booking_com_hotel_id,
        expedia_hotel_id,
        door_bot_access_type,
        uses_key_cafe,
        longitude,
        latitude,
        last_sync_at,
        amenities,
        parking_type,
        expedia_vip_gift
      FROM buildings 
      ${whereClause}
      ORDER BY building_name ASC
      LIMIT ? OFFSET ?
    `;

    const buildings = await this.dataSource.query(buildingsQuery, [
      ...params,
      limitNum,
      skip,
    ]);

    // Get distinct cities and property types for filters
    const citiesQuery =
      'SELECT DISTINCT city FROM buildings WHERE city IS NOT NULL ORDER BY city ASC';
    const propertyTypesQuery =
      'SELECT DISTINCT property_type FROM buildings WHERE property_type IS NOT NULL ORDER BY property_type ASC';

    const [cities, propertyTypes] = await Promise.all([
      this.dataSource.query(citiesQuery),
      this.dataSource.query(propertyTypesQuery),
    ]);

    return {
      data: buildings,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
      filters: {
        cities: cities.map((c: any) => c.city),
        propertyTypes: propertyTypes.map((pt: any) => pt.property_type),
      },
    };
  }

  findOne(id: number) {
    return `This action returns a #${id} market`;
  }

  async update(updatePricingBodyDto: UpdatePricingBodyDto) {
    const update = await this.pricingParamsModel.findOneAndUpdate(
      {
        pricing_param_class: updatePricingBodyDto.paramClass,
        param: updatePricingBodyDto?.param?.toString(),
      },

      {
        $set: {
          ...(updatePricingBodyDto?.val
            ? {
                val: updatePricingBodyDto?.val,
              }
            : {
                notes: updatePricingBodyDto?.notes,
              }),
        },
      },
      {
        upsert: true,
        new: true,
      },
    );
    return update;
  }

  async triggerPricing(triggerPricingDto: TriggerPricingDto) {
    // Find listing
    const listing = await this.listingModel.findOne({
      externalListingId:
        triggerPricingDto.propertyId ?? triggerPricingDto.propertyIds?.[0],
    });

    if (!listing) {
      throw new NotFoundException('Listing not found');
    }
    const properties = [
      triggerPricingDto.propertyId,
      ...(triggerPricingDto.propertyIds ? triggerPricingDto.propertyIds : []),
    ].filter(Boolean);

    // If parallel is false (default), queue the jobs and return
    if (!triggerPricingDto.parallel) {
      await this.notificationService.queuePricingTriggerJobs(properties);
      return {
        request: triggerPricingDto,
        response: { message: 'Pricing jobs queued successfully', properties },
      };
    }

    // Only trigger summary if trigger_summary is true
    if (triggerPricingDto.trigger_summary) {
      // Prepare and send trigger summary request
      const summaryUrl = `${keys.pricingAppBaseUrl}/api/summary`;
      const summaryPayload = {
        service: listing.pms,
        props: properties,
      };

      const triggerSummaryHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keys.pricingAppBearerToken}`, // Added Bearer token
      };

      try {
        // Trigger summary endpoint first
        const summaryResponse = await firstValueFrom(
          this.httpService
            .post(summaryUrl, summaryPayload, {
              headers: triggerSummaryHeaders,
            })
            .pipe(timeout(61000)),
        );
        console.log('Summary trigger response:', summaryResponse.data);
      } catch (error) {
        throw new BadRequestException(
          `Failed to trigger summary: ${
            typeof error.response?.data?.detail == 'string'
              ? error.response?.data?.detail
              : error.message
          }`,
        );
      }
    }

    // Prepare the request payload for triggering pricing
    const pricingPayload = {
      service: listing.pms, // Using the PMS from the listing
      props: properties, // Array with the property ID
      daily: triggerPricingDto.daily ?? true, // Use DTO value or default to true
      stays: triggerPricingDto.stays ?? true, // Use DTO value or default to true
      push_to_pms: triggerPricingDto.push_to_pms ?? true, // Use DTO value or default to true
      staging: triggerPricingDto.staging ?? false, // Use DTO value or default to false
      parallel: triggerPricingDto.parallel ?? false, // Use DTO value or default to false
    };

    const url = `${keys.pricingAppBaseUrl}/api/trigger-pricing`; // Endpoint for triggering pricing

    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${keys.pricingAppBearerToken}`, // Added Bearer token
    };
    // Will be removed after this endpoint starts working
    console.log(url, pricingPayload, { headers });

    try {
      // Making the POST request to trigger pricing
      const response = await firstValueFrom(
        this.httpService
          .post(url, pricingPayload, {
            headers,
            timeout: 60000, // 60 seconds in milliseconds
          })
          .pipe(timeout(61000)), // Adding a slightly larger timeout for the Observable
      );

      // Will be removed after this endpoint starts working
      console.log(response);

      // Return both the original DTO and the response data
      return {
        request: triggerPricingDto,
        response: response.data,
      };
    } catch (error) {
      // Handle potential errors
      throw new BadRequestException(
        `Failed to trigger pricing: ${
          typeof error.response?.data?.detail == 'string'
            ? error.response?.data?.detail
            : error.message
        }`,
      );
    }
  }

  async deletePricing(deletePricingDto: DeletePricingDto) {
    if (deletePricingDto.paramClass === 'gptpricing_default') {
      await this.pricingParamsModel.deleteMany({
        param: deletePricingDto.param,
      });
    } else {
      await this.pricingParamsModel.deleteOne({
        param: deletePricingDto.param,
        pricing_param_class: deletePricingDto.paramClass,
      });
    }
    return;
  }

  async updateCity(
    email: string,
    id: string,
    updateCityBodyDto: UpdateCityBodyDto,
  ) {
    const updateFields: Record<string, any> = {};

    if (updateCityBodyDto.pricelabsId !== undefined) {
      updateFields.pricelabsId = updateCityBodyDto.pricelabsId;
    }

    if (updateCityBodyDto.beyondPricingId !== undefined) {
      updateFields.beyondPricingId = updateCityBodyDto.beyondPricingId;
    }

    const update = await this.cityModel.findOneAndUpdate(
      {
        _id: id,
      },
      {
        $set: updateFields,
      },
      { new: true },
    );

    return update;
  }

  async verifyPricing({
    listings,
    title = 'Cron',
  }: {
    listings: {
      name: string;
      id: string;
    }[];
    title: string;
  }) {
    const startDate = moment().format('YYYY-MM-DD');
    const endDate = moment().add(730, 'days').format('YYYY-MM-DD');

    const verificationList = [];

    for (const listing of listings) {
      const priceData = await this.rentalsUnitedService.getPricingData(
        listing.id,
        startDate,
        endDate,
      );
      if (!priceData) {
        continue;
      }

      const { dbData, ruData } = priceData as any;

      // Utility to extract dates from data arrays
      const getDateKeys = (dataArray: any[]) =>
        new Set(dataArray.map((item) => Object.keys(item)[0]));

      const dbDates = getDateKeys(dbData);
      const allDates = new Set([...Array.from(dbDates)]);

      // Verify LOS price values
      const losMatch = {
        verifiedSuccessfully: true,
        failedDates: [],
        listing,
        lastSummaryTime: null as string | null,
      };

      // Fetch last summary time for this listing
      try {
        const summaryQuery = `
          SELECT last_modified 
          FROM summary 
          WHERE multiunit_id = ? 
          ORDER BY last_modified DESC 
          LIMIT 1
        `;

        const summaryResult = await this.dataSource.query(summaryQuery, [
          listing.id,
        ]);

        if (summaryResult && summaryResult.length > 0) {
          losMatch.lastSummaryTime = moment(
            summaryResult[0].last_modified,
          ).format('YYYY-MM-DD');
        }
      } catch (error) {
        console.error(
          `Failed to fetch summary for listing ${listing.id}:`,
          error,
        );
      }

      Array.from(allDates).forEach((date: any) => {
        const dbEntry = dbData.find(
          (item: any) => Object.keys(item)[0] === date,
        );
        const ruEntry = ruData.find(
          (item: any) => Object.keys(item)[0] === date,
        );

        if (!dbEntry || !ruEntry) {
          losMatch.verifiedSuccessfully = false;
          return;
        }

        const dbLosMap = new Map(
          dbEntry[date].los.map((l: any) => [l.nights, parseFloat(l.price)]),
        );
        const ruLosMap = new Map(
          ruEntry[date].los.map((l: any) => [l.nights, parseFloat(l.price)]),
        );
        // Check prices for nights that exist in both systems
        dbLosMap.forEach((dbPrice, nights) => {
          const ruPrice = ruLosMap.get(nights);
          if (ruPrice !== undefined && ruPrice !== dbPrice) {
            losMatch.verifiedSuccessfully = false;
          }
        });
        if (!losMatch.verifiedSuccessfully) {
          losMatch.failedDates.push(date);
        }
      });
      verificationList.push(losMatch);
    }

    const finalReport = `🕵️ ${title} Pricing Verification Report (${startDate} - ${endDate}):\n${verificationList
      .map((e) => {
        const lastSummaryInfo = e.lastSummaryTime
          ? `Last summary: ${e.lastSummaryTime}`
          : 'Last summary: Not available';

        return `${e.verifiedSuccessfully ? `✅ ${e.listing.name}` : `🚨 ${e.listing.name} - Failed dates: ${e.failedDates.join(', ')}`} - ${lastSummaryInfo}`;
      })
      .join('\n')}`;

    await this.notificationService.postToSlack(finalReport);

    return finalReport;
  }

  /**
   * Check for abnormal $5000 pricing on 30-day length of stay by comparing RU API vs Database
   * This detects cases where RU shows $5000 but DB doesn't match (missing or different price)
   * @param listings Array of listings to check with name and id properties
   * @param errorThreshold Minimum error percentage to include listing (e.g., 80 = only show listings with >80% error rate)
   * @returns Object with status and data containing affected listings
   */
  async checkAbnormalPricing({
    listings,
    errorThreshold = 0,
  }: {
    listings: {
      name: string;
      id: string;
    }[];
    errorThreshold?: number;
  }) {
    const abnormalPricingListings = [];
    const startDate = moment().format('YYYY-MM-DD');
    const endDate = moment().add(60, 'days').format('YYYY-MM-DD');

    for (const listing of listings) {
      try {
        // Fetch pricing data directly from Rentals United API
        const ruPricing = await this.rentalsUnitedService.fetchPropertyPrices(
          listing.id,
          startDate,
          endDate,
        );

        if (!ruPricing || ruPricing.length === 0) {
          console.log(
            `No pricing data available from RU for listing ${listing.id}`,
          );
          continue;
        }

        // Fetch database pricing for comparison
        const dbQuery = `
          SELECT date, price
          FROM los_pricing
          WHERE multiunit_id = ?
          AND los = 30
          AND date BETWEEN ? AND ?
          ORDER BY date
        `;

        const dbPricing = await this.dataSource.query(dbQuery, [
          listing.id,
          startDate,
          endDate,
        ]);

        // Create a map of DB prices by date for quick lookup
        const dbPriceMap = new Map();
        if (dbPricing && dbPricing.length > 0) {
          dbPricing.forEach((row) => {
            const dateStr = moment(row.date).format('YYYY-MM-DD');
            dbPriceMap.set(dateStr, parseFloat(row.price));
          });
        }

        // Parse RU pricing data to find 30-day LOS pricing at exactly $5000
        const affectedDateRanges = [];
        let allDatesCount = 0; // Track ALL dates from RU

        for (const priceData of ruPricing) {
          const dateRangeKey = Object.keys(priceData)[0];
          const priceInfo = priceData[dateRangeKey];

          // Parse date range to count ALL dates
          const [dateFromStr, dateToStr] = dateRangeKey
            .split(' to ')
            .map((d) => d.trim());

          const currentDate = moment(dateFromStr);
          const endOfRange = moment(dateToStr);
          let rangeSize = 0;

          while (currentDate.isSameOrBefore(endOfRange)) {
            rangeSize++;
            currentDate.add(1, 'day');
          }

          allDatesCount += rangeSize; // Count all dates regardless of price

          if (priceInfo.los && Array.isArray(priceInfo.los)) {
            // Check for 30-night LOS with $5000 price
            const abnormal30DayPricing = priceInfo.los.find(
              (losItem) =>
                losItem.nights === '30' && parseFloat(losItem.price) === 5000,
            );

            if (abnormal30DayPricing) {
              // Generate all dates in this range
              const datesInRange = [];
              const resetDate = moment(dateFromStr);

              while (resetDate.isSameOrBefore(endOfRange)) {
                datesInRange.push(resetDate.format('YYYY-MM-DD'));
                resetDate.add(1, 'day');
              }

              // Check if any date in this range has mismatched pricing
              const mismatchedDates = [];
              const missingDates = [];
              const matchedDates = [];

              for (const date of datesInRange) {
                const dbPrice = dbPriceMap.get(date);

                if (dbPrice === undefined) {
                  // Date doesn't exist in DB
                  missingDates.push(date);
                } else if (dbPrice !== 5000) {
                  // DB has different price
                  mismatchedDates.push({ date, dbPrice });
                } else {
                  // Both RU and DB show $5000 - this is OK
                  matchedDates.push(date);
                }
              }

              // Only flag as issue if there are missing or mismatched dates
              if (mismatchedDates.length > 0 || missingDates.length > 0) {
                const errorDates = missingDates.length + mismatchedDates.length;

                affectedDateRanges.push({
                  dateRange: dateRangeKey,
                  ruPrice: abnormal30DayPricing.price,
                  missingDates,
                  mismatchedDates,
                  matchedDates: matchedDates.length,
                  errorDates,
                });
              }
            }
          }
        }

        if (affectedDateRanges.length > 0) {
          // Calculate error percentage for this listing based on ALL dates
          const listingErrorDates = affectedDateRanges.reduce(
            (sum, dr) => sum + dr.errorDates,
            0,
          );
          const listingErrorPercentage =
            allDatesCount > 0
              ? ((listingErrorDates / allDatesCount) * 100).toFixed(1)
              : '0.0';

          // Only include listing if error percentage exceeds threshold
          const errorPercentageValue = parseFloat(listingErrorPercentage);
          if (errorPercentageValue >= errorThreshold) {
            abnormalPricingListings.push({
              listing,
              dateRanges: affectedDateRanges,
              count: affectedDateRanges.length,
              totalDates: allDatesCount, // ALL dates from RU, not just $5000 dates
              errorDates: listingErrorDates,
              errorPercentage: listingErrorPercentage,
            });
          }
        }
      } catch (error) {
        console.error(
          `Failed to check abnormal pricing from RU for listing ${listing.id}:`,
          error.message,
        );
      }
    }

    // Send Slack notification if abnormal pricing detected
    if (abnormalPricingListings.length > 0) {
      const thresholdText =
        errorThreshold > 0 ? ` (Error Rate ≥ ${errorThreshold}%)` : '';
      const message = `🚨 Abnormal $5000 Pricing Alert${thresholdText}\n\nDetected ${abnormalPricingListings.length} listing(s) with RU/DB mismatch:\n\n${abnormalPricingListings
        .map((item) => {
          return `🚨 ${item.listing.name} - ID: ${item.listing.id}`;
        })
        .join('\n')}`;

      await this.notificationService.postToSlack(message);
      return {
        status: 'abnormal_pricing_detected',
        data: abnormalPricingListings,
      };
    }

    return { status: 'all_clear', data: [] };
  }

  /**
   * Get FSP melted price
   */
  async getFspMeltedPrice(query: GetFspPricingDto) {
    return this.hyatusService.getFspMelted({
      propertyId: query.propertyId,
      startDate: query.startDate,
      los: query.los,
    });
  }

  /**
   * Get FSP nightly total
   */
  async getFspNightlyTotal(query: GetFspPricingDto) {
    return this.hyatusService.getTotalFspMelted({
      propertyId: query.propertyId,
      startDate: query.startDate,
      los: query.los,
    });
  }

  /**
   * Create a pricing snapshot for a property
   */
  async createPricingSnapshot(
    dto: CreatePricingSnapshotDto,
  ): Promise<PricingSnapshotResponseDto> {
    const {
      propertyId,
      snapshotDate,
      snapshotType = SnapshotType.DAILY,
      notes,
    } = dto;

    // Get current pricing data for the property
    const pricingData = await this.findPriceParams(
      { propertId: propertyId },
      null,
    );

    // Check if snapshot already exists for this date
    const existingSnapshot = await this.pricingSnapshotModel.findOne({
      propertyId,
      snapshotDate: snapshotDate ? new Date(snapshotDate) : new Date(),
      snapshotType,
    });

    if (existingSnapshot) {
      throw new ConflictException(
        'Snapshot already exists for this property and date',
      );
    }

    // Create new snapshot
    const snapshot = new this.pricingSnapshotModel({
      propertyId,
      snapshotDate: snapshotDate ? new Date(snapshotDate) : new Date(),
      pricingData: pricingData.data || {},
      snapshotType,
      notes,
    });

    await snapshot.save();
    return {
      _id: snapshot._id.toString(),
      propertyId: snapshot.propertyId,
      snapshotDate: snapshot.snapshotDate,
      pricingData: snapshot.pricingData,
      notes: snapshot.notes,
      snapshotType: snapshot.snapshotType,
      createdAt: snapshot.createdAt,
      updatedAt: snapshot.updatedAt,
    };
  }

  /**
   * Get pricing snapshots for a property
   */
  async getPricingSnapshots(dto: GetPricingSnapshotsDto) {
    const {
      propertyId,
      startDate,
      endDate,
      snapshotType = SnapshotType.DAILY,
      page = 1,
      limit = 30,
    } = dto;

    const query: any = { propertyId, snapshotType };

    if (startDate || endDate) {
      query.snapshotDate = {};
      if (startDate) {
        query.snapshotDate.$gte = new Date(startDate);
      }
      if (endDate) {
        query.snapshotDate.$lte = new Date(endDate);
      }
    }

    const skip = (page - 1) * limit;

    const [snapshots, total] = await Promise.all([
      this.pricingSnapshotModel
        .find(query)
        .sort({ snapshotDate: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.pricingSnapshotModel.countDocuments(query),
    ]);

    return {
      data: snapshots,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Generate daily pricing snapshots for all properties
   * This method should be called by a cron job
   */
  async generateDailySnapshots(): Promise<void> {
    try {
      // Get all active properties
      const properties = await this.listingModel
        .find({ isListed: true, active: true })
        .select('externalListingId')
        .lean()
        .exec();

      const today = new Date();
      today.setDate(today.getDate() - 2);
      today.setHours(0, 0, 0, 0);

      for (const property of properties) {
        try {
          // Check if snapshot already exists for today
          const existingSnapshot = await this.pricingSnapshotModel.findOne({
            propertyId: property.externalListingId,
            snapshotDate: today,
            snapshotType: SnapshotType.DAILY,
          });

          if (existingSnapshot) {
            console.log(
              `Snapshot already exists for property ${property.externalListingId} on ${today.toISOString().split('T')[0]}`,
            );
            continue;
          }

          // Get current pricing data
          const pricingData = await this.findPriceParams(
            { propertId: property.externalListingId },
            null,
          );

          // Create snapshot
          const snapshot = new this.pricingSnapshotModel({
            propertyId: property.externalListingId,
            snapshotDate: today,
            pricingData: pricingData.data || {},
            snapshotType: SnapshotType.DAILY,
            notes: 'Daily automated snapshot',
          });

          await snapshot.save();
          console.log(
            `Created daily snapshot for property ${property.externalListingId}`,
          );
        } catch (error) {
          console.error(
            `Error creating snapshot for property ${property.externalListingId}:`,
            error,
          );
        }
      }

      console.log(
        `Daily snapshot generation completed for ${properties.length} properties`,
      );
    } catch (error) {
      console.error('Error generating daily snapshots:', error);
      throw error;
    }
  }

  /**
   * Delete old snapshots (older than specified days)
   */
  async cleanupOldSnapshots(daysToKeep: number = 90): Promise<void> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

    const result = await this.pricingSnapshotModel.deleteMany({
      snapshotDate: { $lt: cutoffDate },
    });

    console.log(
      `Cleaned up ${result.deletedCount} old snapshots older than ${daysToKeep} days`,
    );
  }
}

const getReservationProjection = (fields: string[] = []) => {
  const defaultFields = {
    _id: 1,
    guestFirstName: 1,
    guestLastName: 1,
    numberOfGuests: 1,
    guestEmail: 1,
    guestPhone: 1,
    checkInDate: 1,
    checkOutDate: 1,
    lengthOfStay: 1,
    channel: 1,
    reservationStatus: 1,
    propertyId: 1,
    afterFeesNightly: 1,
    reservationId: 1,
    isFriendsFamily: 1,
  };

  if (!fields.length) return defaultFields;

  const projection: Record<string, number> = { _id: 1 };
  fields.forEach((field) => {
    projection[field] = 1;
  });
  return projection;
};
