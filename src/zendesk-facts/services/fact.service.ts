import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { Agent } from 'https';
import { CreateFactDto, CreateFactAnswerDto } from '../dto/create-fact.dto';
import { UpdateFactDto } from '../dto/update-fact.dto';
import { QueryFactsDto } from '../dto/query-facts.dto';
import { Fact } from '../schemas/fact.schema';
import { FactCategory } from '../schemas/fact-category.schema';
import { Listing } from 'src/pms/schemas/listing.schema';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Reservation } from 'src/pms/schemas/reservation.schema';
import { FactLevel } from '../schemas/fact.schema';

@Injectable()
export class FactService {
  constructor(
    @InjectModel(Fact.name, 'listings') private factModel: Model<Fact>,
    @InjectModel(FactCategory.name, 'listings')
    private factCategoryModel: Model<FactCategory>,
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<Listing>,
    @InjectModel(Reservation.name, 'listings')
    private reservationModel: Model<Reservation>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private httpService: HttpService,
  ) {}

  /**
   * Updates fact embeddings by calling the external API
   * @param factId The fact ID to update embeddings for
   */
  private async updateFactEmbeddings(factId: string): Promise<void> {
    try {
      const url = 'https://fast.gptpricing.com/facts/update-fact-embeddings';

      const headers = {
        'Content-Type': 'application/json',
        accept: 'application/json',
      };

      const params = {
        fact_id: factId,
      };

      // Make the API request
      await firstValueFrom(
        this.httpService.post(
          url,
          {},
          {
            headers,
            params,
            httpsAgent: new Agent({
              rejectUnauthorized: false, // This is equivalent to --insecure
            }),
          },
        ),
      );
    } catch (error) {
      console.error(
        `Failed to update embeddings for fact ${factId}:`,
        error.message,
      );
      // Don't throw error to avoid breaking the main fact operations
      // Just log the error and continue
    }
  }

  async create(createFactDto: CreateFactDto): Promise<any> {
    try {
      const {
        title,
        priority = 'medium',
        status = 'active',
        isActive = true,
        categories = [],
        answers = [],
        tags = [],
        metadata = {},
        source,
        sourceUrl,
        expirationDate,
        overridesParent = false,
        parentFactId,
        language = 'en',
        translations = {},
        categorizationConfidence,
        notes,
      } = createFactDto;

      console.log(createFactDto, 'before createFactDto');

      // Validate parent fact exists if parentFactId is provided
      if (parentFactId) {
        const parentFact = await this.factModel.findById(parentFactId);
        if (!parentFact) {
          throw new BadRequestException(
            `Parent fact with ID ${parentFactId} not found`,
          );
        }
      }

      // Process answers
      const processedAnswers = answers.map((answer: CreateFactAnswerDto) => ({
        content: answer.content,
        level: answer.level,
        priority: answer.priority || 'medium',
        status: answer.status || 'active',
        is_active: answer.isActive !== undefined ? answer.isActive : true,
        city_ids: answer.cityIds || [],
        building_ids: answer.buildingIds || [],
        multi_unit_ids: answer.multiUnitIds || [],
        listing_ids: answer.listingIds || [],
        effective_from:
          answer.effectiveFrom && answer.effectiveFrom.trim() !== ''
            ? new Date(answer.effectiveFrom)
            : undefined,
        effective_until:
          answer.effectiveUntil && answer.effectiveUntil.trim() !== ''
            ? new Date(answer.effectiveUntil)
            : undefined,
        tags: answer.tags || [],
        source: answer.source || undefined,
        source_url: answer.sourceUrl || undefined,
        last_verified:
          answer.lastVerified && answer.lastVerified.trim() !== ''
            ? new Date(answer.lastVerified)
            : undefined,
        language: answer.language || 'en',
        translations: answer.translations || {},
        usage_count: 0,
        last_used: undefined,
        categorization_confidence: answer.categorizationConfidence || undefined,
        created_at: new Date(),
        updated_at: new Date(),
      }));

      const factData = {
        title,
        priority,
        status,
        is_active: isActive,
        categories: categories.map((catId) => new Types.ObjectId(catId)),
        answers: processedAnswers,
        tags,
        metadata,
        source: source || undefined,
        source_url: sourceUrl || undefined,
        expiration_date:
          expirationDate && expirationDate.trim() !== ''
            ? new Date(expirationDate)
            : undefined,
        last_verified_time: new Date(),
        overrides_parent: overridesParent,
        parent_fact_id: parentFactId
          ? new Types.ObjectId(parentFactId)
          : undefined,
        language,
        translations,
        categorization_confidence: categorizationConfidence || undefined,
        notes: notes || undefined,
        usage_count: 0,
        last_used: undefined,
      };

      const createdFact = new this.factModel(factData);
      const result = await createdFact.save();

      console.log(createFactDto, 'result createFactDto');

      // Update embeddings for the newly created fact
      this.updateFactEmbeddings(result._id.toString());

      return this.findOne(result._id.toString());
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(`Failed to create fact: ${error.message}`);
    }
  }

  async findAll(
    filter: any = {},
    pagination: any = {},
  ): Promise<{ data: any[]; total: number }> {
    // Build filters using $and to avoid clobbering conditions like $or
    const andConditions: any[] = [{ is_active: true }];

    // Fact IDs filtering
    if (filter.factIds && filter.factIds.length > 0) {
      andConditions.push({
        _id: { $in: filter.factIds.map((id) => new Types.ObjectId(id)) },
      });
    }

    // Category filtering
    if (filter.category) {
      andConditions.push({
        categories: { $in: [new Types.ObjectId(filter.category)] },
      });
    }

    // Priority filtering
    if (filter.priority) {
      andConditions.push({ priority: filter.priority });
    }

    // Status filtering
    if (filter.status) {
      andConditions.push({ status: filter.status });
    }

    // Tags filtering - matches any of the specified tags at fact level or answer level
    if (filter.tags && filter.tags.length > 0) {
      andConditions.push({
        $or: [
          { tags: { $in: filter.tags } },
          { 'answers.tags': { $in: filter.tags } },
        ],
      });
    }

    // Expired filtering (yes/no)
    if (filter.expired) {
      const now = new Date();
      if (String(filter.expired).toLowerCase() === 'yes') {
        andConditions.push({ expiration_date: { $lt: now } });
      } else if (String(filter.expired).toLowerCase() === 'no') {
        andConditions.push({
          $or: [
            { expiration_date: { $gte: now } },
            { expiration_date: { $exists: false } },
            { expiration_date: null },
          ],
        });
      }
    }

    // Search filtering (search or searchText)
    const searchText = filter.search || filter.searchText;
    if (searchText) {
      andConditions.push({
        $or: [
          { title: { $regex: searchText, $options: 'i' } },
          { 'answers.content': { $regex: searchText, $options: 'i' } },
        ],
      });
    }

    const query: any =
      andConditions.length > 1 ? { $and: andConditions } : andConditions[0];

    // Get total count
    const total = await this.factModel.countDocuments(query);

    // Build query with pagination and sorting
    let factQuery = this.factModel
      .find(query)
      .select('-question_embedding')
      .populate('categories', 'name');

    // Apply sorting
    const sortField = pagination.sortBy || 'created_at';
    const sortOrder = pagination.sortOrder === 'ASC' ? 1 : -1;
    factQuery = factQuery.sort({ [sortField]: sortOrder });

    // Apply pagination
    const page = pagination.page || 1;
    const limit = pagination.limit || 10;
    const skip = (page - 1) * limit;

    factQuery = factQuery.skip(skip).limit(limit);

    const results = await factQuery.exec();
    let formattedResults = await this.formatFactResults(results);

    // Add contextual answers if level and id are provided
    if (filter.level && filter.id) {
      formattedResults = await this.addContextualAnswers(
        formattedResults,
        filter.level,
        filter.id,
      );
    }

    return {
      data: formattedResults,
      total,
    };
  }

  async findOne(id: string): Promise<any> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid fact ID format');
    }

    const result = await this.factModel
      .findById(id)
      .populate('categories', 'name')
      .exec();

    if (!result) {
      throw new NotFoundException(`Fact with ID ${id} not found`);
    }

    const formattedResults = await this.formatFactResults([result]);
    return formattedResults[0];
  }

  async queryFacts(queryDto: QueryFactsDto) {
    const matchConditions: any = { is_active: true };

    // Category filtering
    if (queryDto.categories?.length) {
      matchConditions.categories = {
        $in: queryDto.categories.map((id) => new Types.ObjectId(id)),
      };
    }

    // Level filtering - now applies to answers
    if (queryDto.levels?.length) {
      matchConditions['answers.level'] = { $in: queryDto.levels };
    }

    // Tags filtering
    if (queryDto.tags?.length) {
      matchConditions.tags = { $in: queryDto.tags };
    }

    // Language filtering
    if (queryDto.language) {
      matchConditions.language = queryDto.language;
    }

    // Text search - search in fact title and answer content
    if (queryDto.searchText) {
      matchConditions.$or = [
        { title: { $regex: queryDto.searchText, $options: 'i' } },
        { 'answers.content': { $regex: queryDto.searchText, $options: 'i' } },
      ];
    }

    // Effective date filtering - now applies to answers
    if (queryDto.includeCurrentlyEffective !== false) {
      const now = new Date();
      matchConditions['answers.$or'] = [
        {
          $or: [
            { 'answers.effective_from': null },
            { 'answers.effective_from': { $lte: now } },
          ],
        },
        {
          $or: [
            { 'answers.effective_until': null },
            { 'answers.effective_until': { $gte: now } },
          ],
        },
      ];
    }

    // Sorting
    const sortField = queryDto.sortBy || 'usage_count';
    const sortOrder = queryDto.sortOrder === 'asc' ? 1 : -1;
    const sortOptions: any = { [sortField]: sortOrder };

    // Build query
    let query = this.factModel
      .find(matchConditions)
      .populate('categories', 'name');

    // Apply sorting
    query = query.sort(sortOptions);

    // Get total count
    const total = await this.factModel.countDocuments(matchConditions);

    // Apply pagination
    const skip = queryDto.skip || 0;
    const limit = queryDto.limit || 100;
    query = query.skip(skip).limit(limit);

    const facts = await query.exec();
    const formattedFacts = await this.formatFactResults(facts);

    // Update usage statistics
    if (formattedFacts.length > 0) {
      const factIds = formattedFacts.map((f) => new Types.ObjectId(f.id));
      await this.factModel.updateMany(
        { _id: { $in: factIds } },
        {
          $inc: { usage_count: 1 },
          $set: { last_used: new Date() },
        },
      );
    }

    return {
      facts: formattedFacts,
      total,
      hierarchyContext: null,
    };
  }

  async update(id: string, updateFactDto: UpdateFactDto): Promise<any> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid fact ID format');
    }

    // Validate parent fact exists if parentFactId is being updated
    if (updateFactDto.parentFactId !== undefined) {
      if (updateFactDto.parentFactId) {
        if (!Types.ObjectId.isValid(updateFactDto.parentFactId)) {
          throw new BadRequestException('Invalid parent fact ID format');
        }
        const parentFact = await this.factModel.findById(
          updateFactDto.parentFactId,
        );
        if (!parentFact) {
          throw new BadRequestException(
            `Parent fact with ID ${updateFactDto.parentFactId} not found`,
          );
        }
      }
    }

    const updateData: any = {
      updated_at: new Date(),
      last_verified_time: new Date(),
    };

    // Build update object
    Object.entries(updateFactDto).forEach(([key, value]) => {
      if (value !== undefined) {
        switch (key) {
          case 'isActive':
            updateData.is_active = value;
            break;
          case 'sourceUrl':
            updateData.source_url = value;
            break;
          case 'categorizationConfidence':
            updateData.categorization_confidence = value;
            break;
          case 'notes':
            updateData.notes = value;
            break;
          case 'expirationDate':
            updateData.expiration_date =
              (value as string).trim() !== ''
                ? new Date(value as string)
                : undefined;
            break;
          case 'categories':
            updateData.categories = value.map(
              (catId: string) => new Types.ObjectId(catId),
            );
            break;
          case 'answers':
            // Process answers for update
            const processedAnswers = value.map((answer: any) => ({
              content: answer.content,
              level: answer.level,
              priority: answer.priority || 'medium',
              status: answer.status || 'active',
              is_active: answer.isActive !== undefined ? answer.isActive : true,
              city_ids: answer.cityIds || [],
              building_ids: answer.buildingIds || [],
              multi_unit_ids: answer.multiUnitIds || [],
              listing_ids: answer.listingIds || [],
              effective_from:
                answer.effectiveFrom && answer.effectiveFrom.trim() !== ''
                  ? new Date(answer.effectiveFrom)
                  : undefined,
              effective_until:
                answer.effectiveUntil && answer.effectiveUntil.trim() !== ''
                  ? new Date(answer.effectiveUntil)
                  : undefined,
              tags: answer.tags || [],
              source: answer.source || undefined,
              source_url: answer.sourceUrl || undefined,
              last_verified:
                answer.lastVerified && answer.lastVerified.trim() !== ''
                  ? new Date(answer.lastVerified)
                  : undefined,
              language: answer.language || 'en',
              translations: answer.translations || {},
              usage_count: answer.usage_count || 0,
              last_used: answer.last_used || undefined,
              categorization_confidence:
                answer.categorizationConfidence || undefined,
              created_at: answer.created_at || new Date(),
              updated_at: new Date(),
            }));
            updateData.answers = processedAnswers;
            break;
          default:
            updateData[key] = value;
        }
      }
    });

    const result = await this.factModel.findByIdAndUpdate(id, updateData, {
      new: true,
    });

    if (!result) {
      throw new NotFoundException(`Fact with ID ${id} not found`);
    }

    // Update embeddings for the updated fact
    this.updateFactEmbeddings(id);

    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid fact ID format');
    }

    const result = await this.factModel.findByIdAndDelete(id);

    if (!result) {
      throw new NotFoundException(`Fact with ID ${id} not found`);
    }
  }

  async findByCategory(categoryId: string): Promise<any[]> {
    if (!Types.ObjectId.isValid(categoryId)) {
      throw new BadRequestException('Invalid category ID format');
    }

    const results = await this.factModel
      .find({
        is_active: true,
        categories: new Types.ObjectId(categoryId),
      })
      .select('-question_embedding')
      .populate('categories', 'name')
      .sort({ usage_count: -1, created_at: -1 })
      .exec();

    return this.formatFactResults(results);
  }

  async autoCategorizeFact(
    factId: string,
    categoryIds: string[],
    confidence: number,
  ): Promise<any> {
    if (!Types.ObjectId.isValid(factId)) {
      throw new BadRequestException('Invalid fact ID format');
    }

    const categoryObjectIds = categoryIds.map((id) => {
      if (!Types.ObjectId.isValid(id)) {
        throw new BadRequestException(`Invalid category ID format: ${id}`);
      }
      return new Types.ObjectId(id);
    });

    const result = await this.factModel.findByIdAndUpdate(
      factId,
      {
        categories: categoryObjectIds,
        categorization_confidence: confidence,
        last_verified: new Date(),
        last_verified_time: new Date(),
        updated_at: new Date(),
      },
      { new: true },
    );

    if (!result) {
      throw new NotFoundException(`Fact with ID ${factId} not found`);
    }

    return this.findOne(factId);
  }

  private async getCategoryNames(
    categoryIds: string[],
  ): Promise<Map<string, string>> {
    const categoryMap = new Map<string, string>();

    if (!categoryIds || categoryIds.length === 0) {
      return categoryMap;
    }

    try {
      const categories = await this.factCategoryModel
        .find({
          _id: {
            $in: categoryIds.map((id) => new Types.ObjectId(id)),
          },
        })
        .select('_id name')
        .exec();

      categories.forEach((cat) => {
        categoryMap.set(cat._id.toString(), cat.name);
      });
    } catch (error) {
      console.error('Error fetching category names:', error);
    }

    return categoryMap;
  }

  private async formatFactResults(results: any[]): Promise<any[]> {
    // Collect all category IDs
    const allCategoryIds = new Set<string>();
    results.forEach((result) => {
      const resultObj = result.toObject ? result.toObject() : result;
      if (resultObj.categories) {
        resultObj.categories.forEach((cat: any) => {
          if (cat && typeof cat === 'string') {
            allCategoryIds.add(cat);
          } else if (cat && typeof cat === 'object' && cat._id) {
            allCategoryIds.add(cat._id.toString());
          }
        });
      }
    });

    // Fetch all category names in one query
    const categoryNames = await this.getCategoryNames(
      Array.from(allCategoryIds),
    );

    return results.map((result) => {
      const resultObj = result.toObject ? result.toObject() : result;
      const expirationDateValue =
        resultObj.expiration_date !== undefined &&
        resultObj.expiration_date !== null
          ? resultObj.expiration_date
          : resultObj.expirationDate;
      return {
        id: resultObj._id.toString(),
        title: resultObj.title,
        priority: resultObj.priority,
        status: resultObj.status,
        is_active: resultObj.is_active,
        tags: resultObj.tags || [],
        metadata: resultObj.metadata || {},
        source: resultObj.source,
        source_url: resultObj.source_url,
        expiration_date: expirationDateValue,
        last_verified: resultObj.last_verified,
        last_verified_time: resultObj.last_verified_time,
        overrides_parent: resultObj.overrides_parent,
        parent_fact_id: resultObj.parent_fact_id?.toString() || null,
        language: resultObj.language,
        translations: resultObj.translations || {},
        usage_count: resultObj.usage_count || 0,
        last_used: resultObj.last_used,
        categorization_confidence: resultObj.categorization_confidence,
        notes: resultObj.notes,
        created_at: resultObj.created_at,
        updated_at: resultObj.updated_at,
        categories: resultObj.categories
          ? resultObj.categories.map((cat: any) => {
              const categoryId =
                typeof cat === 'string'
                  ? cat
                  : cat._id?.toString() || cat.toString();
              return {
                id: categoryId,
                name: categoryNames.get(categoryId) || null,
              };
            })
          : [],
        answers: resultObj.answers || [],
      };
    });
  }

  async addContextualAnswers(facts: any[], level: string, id: string) {
    let listingId = null;
    let buildingId = null;
    let multiunitId = null;
    let cityId = null;

    // Handle level-based ID lookup
    switch (level) {
      case FactLevel.RESERVATION:
        const reservation = await this.reservationModel.findOne({
          id: id,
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
          externalListingId: id,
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
          externalListingId: id,
        });
        if (multiunit) {
          multiunitId = multiunit.externalListingId;
          buildingId = await this.getBuildingIdFromName(multiunit.buildingName);
          cityId = multiunit.address?.city;
        }
        break;
      case FactLevel.BUILDING:
        buildingId = id;
        cityId = await this.getBuildingCityFromId(buildingId);
        break;
      case FactLevel.CITY:
        cityId = id;
        break;
      default:
        break;
    }

    return facts.map((fact) => {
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

  /**
   * Get all unique tags from facts and answers
   * @returns Object containing array of unique tags
   */
  async getAllUniqueTags(): Promise<{ tags: string[] }> {
    try {
      // Use MongoDB aggregation to get unique tags from both fact-level and answer-level
      const result = await this.factModel.aggregate([
        // Match only active facts
        { $match: { is_active: true } },
        // Project to combine fact tags and answer tags
        {
          $project: {
            allTags: {
              $concatArrays: [
                { $ifNull: ['$tags', []] },
                {
                  $reduce: {
                    input: { $ifNull: ['$answers', []] },
                    initialValue: [],
                    in: {
                      $concatArrays: [
                        '$$value',
                        { $ifNull: ['$$this.tags', []] },
                      ],
                    },
                  },
                },
              ],
            },
          },
        },
        // Unwind the tags array
        { $unwind: '$allTags' },
        // Group to get unique tags
        {
          $group: {
            _id: '$allTags',
          },
        },
        // Sort alphabetically
        { $sort: { _id: 1 } },
      ]);

      // Extract unique tags from the aggregation result
      const uniqueTags = result
        .map((item) => item._id)
        .filter((tag) => tag && tag.trim() !== '');

      return { tags: uniqueTags };
    } catch (error) {
      console.error('Error fetching unique tags:', error);
      throw new BadRequestException(
        `Failed to fetch unique tags: ${error.message}`,
      );
    }
  }
}
