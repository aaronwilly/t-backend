import { Injectable } from '@nestjs/common';
import { CreateZendeskFactDto } from './dto/create-zendesk-fact.dto';
import { UpdateZendeskFactDto } from './dto/update-zendesk-fact.dto';
import { QueryFactsByIdsDto } from './dto/query-facts-by-ids.dto';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { FactCategory } from './entities/category.entity';
import { Fact } from './entities/fact.entity';
import { Listing } from 'src/pms/schemas/listing.schema';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Reservation } from 'src/pms/schemas/reservation.schema';
import { FactLevel } from './schemas/fact.schema';

@Injectable()
export class ZendeskFactsService {
  constructor(
    @InjectModel(FactCategory.name, 'listings')
    private factCategoryModel: Model<FactCategory>,
    @InjectModel(Fact.name, 'listings')
    private factModel: Model<Fact>,
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<Listing>,
    @InjectModel(Reservation.name, 'listings')
    private reservationModel: Model<Reservation>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  create(_createZendeskFactDto: CreateZendeskFactDto) {
    return 'This action adds a new zendeskFact';
  }

  findAll() {
    return `This action returns all zendeskFacts`;
  }

  async findByIds(queryFactsByIdsDto: QueryFactsByIdsDto) {
    console.log(
      `This action returns facts filtered by IDs: ${JSON.stringify(queryFactsByIdsDto)}`,
    );
    // Find all facts that match the IDs in the queryFactsByIdsDto
    let facts = [];

    if (queryFactsByIdsDto.factIds && queryFactsByIdsDto.factIds.length > 0) {
      facts = await this.factModel
        .find({
          _id: { $in: queryFactsByIdsDto.factIds },
        })
        .select(
          '-question_embedding -question_answers_embedding -all_answers_embeddings -answers.answer_embedding',
        )
        .lean();
    } else {
      facts = await this.factModel
        .find({
          ...(queryFactsByIdsDto.searchText
            ? {
                $or: [
                  {
                    title: {
                      $regex: queryFactsByIdsDto.searchText,
                      $options: 'i',
                    },
                  },
                  {
                    'answers.content': {
                      $regex: queryFactsByIdsDto.searchText,
                      $options: 'i',
                    },
                  },
                ],
              }
            : {}),
        })
        .select(
          '-question_embedding -question_answers_embedding -all_answers_embeddings -answers.answer_embedding',
        )
        .lean();
    }

    let listingId = null;
    let buildingId = null;
    let multiunitId = null;
    let cityId = null;

    // Handle level-based ID lookup
    if (queryFactsByIdsDto.level && queryFactsByIdsDto.id) {
      switch (queryFactsByIdsDto.level) {
        case FactLevel.RESERVATION:
          const reservation = await this.reservationModel.findOne({
            id: queryFactsByIdsDto.id,
          });
          const reservationListing = await this.listingModel.findOne({
            externalListingId: reservation.propertyId,
          });
          if (reservation && reservationListing) {
            listingId = reservationListing.externalListingId;
            buildingId = await this.getBuildingIdFromName(
              reservationListing.buildingName,
            );
            multiunitId = reservationListing.parentListingId;
            cityId = reservationListing.address?.city;
          }
          break;
        case FactLevel.LISTING:
          const listing = await this.listingModel.findOne({
            externalListingId: queryFactsByIdsDto.id,
          });
          if (listing) {
            listingId = listing.externalListingId;
            buildingId = await this.getBuildingIdFromName(listing.buildingName);
            multiunitId = listing.parentListingId;
            cityId = listing.address?.city;
          }
          break;
        case FactLevel.MULTI_UNIT:
          const multiunit = await this.listingModel.findOne({
            externalListingId: queryFactsByIdsDto.id,
          });
          if (multiunit) {
            multiunitId = multiunit.externalListingId;
            buildingId = await this.getBuildingIdFromName(
              multiunit.buildingName,
            );
            cityId = multiunit.address?.city;
          }
          break;
        case FactLevel.BUILDING:
          buildingId = queryFactsByIdsDto.id;
          cityId = await this.getBuildingCityFromId(buildingId);
          break;
        case FactLevel.CITY:
          cityId = queryFactsByIdsDto.id;
          break;
        default:
          break;
      }
    }

    const mappedFacts = facts.map((fact) => {
      return {
        ...fact,
        contextualAnswer: (() => {
          // Find answer based on hierarchy: listing → multiunit → building → city → global
          const answers = fact.answers || [];

          // Define the hierarchy levels and their matching conditions
          const hierarchy = [
            {
              level: 'listing',
              condition: (answer) =>
                answer.level === 'listing' &&
                listingId &&
                answer.listing_ids?.includes(listingId),
            },
            {
              level: 'multi_unit',
              condition: (answer) =>
                answer.level === 'multi_unit' &&
                multiunitId &&
                answer.multi_unit_ids?.includes(multiunitId),
            },
            {
              level: 'building',
              condition: (answer) =>
                answer.level === 'building' &&
                buildingId &&
                answer.building_ids?.includes(buildingId),
            },
            {
              level: 'city',
              condition: (answer) =>
                answer.level === 'city' &&
                cityId &&
                answer.city_ids?.includes(cityId),
            },
            {
              level: 'global',
              condition: (answer) => answer.level === 'global',
            },
          ];

          // Find the first matching answer based on hierarchy
          const matchingAnswer = hierarchy
            .map(({ condition }) => answers.find(condition))
            .find(Boolean);

          return matchingAnswer?.content || 'no answer';
        })(),
      };
    });
    // Now we will filter the facts based on the listingId, buildingId, multiunitId, and cityId

    return mappedFacts;
  }

  async getBuildingIdFromName(name: string) {
    const query = `
    SELECT 
    building_id
    FROM buildings
    WHERE building_name = ?
    LIMIT 1
    `;

    const result = await this.dataSource.query(query, [name]);
    console.log(result, name);
    return result[0].building_id || null;
  }

  async getBuildingCityFromId(id: string) {
    const query = `
    SELECT 
    city
    FROM buildings
    WHERE building_id = ?
    LIMIT 1
    `;

    const result = await this.dataSource.query(query, [id]);
    return result[0].city || null;
  }

  findOne(id: number) {
    return `This action returns a #${id} zendeskFact`;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  update(id: number, _updateZendeskFactDto: UpdateZendeskFactDto) {
    return `This action updates a #${id} zendeskFact`;
  }

  remove(id: number) {
    return `This action removes a #${id} zendeskFact`;
  }
}
