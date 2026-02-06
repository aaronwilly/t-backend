import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as Handlebars from 'handlebars';
import {
  CreateRecommendationThemeDto,
  UpdateRecommendationThemeDto,
} from './dto';
import {
  RecommendationTheme,
  ThemeStatus,
} from './schemas/recommendation-theme.schema';

@Injectable()
export class RecommendationThemesService {
  constructor(
    @InjectModel(RecommendationTheme.name, 'listings')
    private themeModel: Model<RecommendationTheme>,
  ) {}

  /**
   * Create a new recommendation theme
   */
  async create(
    createDto: CreateRecommendationThemeDto,
  ): Promise<RecommendationTheme> {
    try {
      const themeData = {
        name: createDto.name,
        version: createDto.version || 1,
        description: createDto.description,
        status: createDto.status || ThemeStatus.DRAFT,
        is_active: createDto.isActive !== undefined ? createDto.isActive : true,
        styles: createDto.styles,
        fonts: createDto.fonts || [],
        scripts: createDto.scripts || [],
        template: createDto.template,
        definitions: createDto.definitions, // Optional for backward compatibility
        preview_image_url: createDto.previewImageUrl,
        tags: createDto.tags || [],
        metadata: createDto.metadata || {},
        author: createDto.author,
      };

      const createdTheme = new this.themeModel(themeData);
      const result = await createdTheme.save();

      return this.findOne(result._id.toString());
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(
        `Failed to create recommendation theme: ${error.message}`,
      );
    }
  }

  /**
   * Find all themes with pagination and filtering
   */
  async findAll(
    filter: {
      search?: string;
      status?: ThemeStatus;
      tags?: string[];
      isActive?: boolean;
    } = {},
    pagination: {
      page?: number;
      limit?: number;
      sortBy?: string;
      sortOrder?: 'ASC' | 'DESC';
    } = {},
  ): Promise<{ data: any[]; total: number }> {
    const andConditions: any[] = [];

    // Active filter
    if (filter.isActive !== undefined) {
      andConditions.push({ is_active: filter.isActive });
    }

    // Status filter
    if (filter.status) {
      andConditions.push({ status: filter.status });
    }

    // Tags filter (OR logic - matches any of the specified tags)
    if (filter.tags && filter.tags.length > 0) {
      andConditions.push({ tags: { $in: filter.tags } });
    }

    // Search filter
    if (filter.search) {
      andConditions.push({
        $or: [
          { name: { $regex: filter.search, $options: 'i' } },
          { description: { $regex: filter.search, $options: 'i' } },
          { author: { $regex: filter.search, $options: 'i' } },
        ],
      });
    }

    const query: any = andConditions.length > 0 ? { $and: andConditions } : {};

    // Get total count
    const total = await this.themeModel.countDocuments(query);

    // Build query with pagination and sorting
    let themeQuery = this.themeModel.find(query);

    // Apply sorting
    const sortField = pagination.sortBy || 'created_at';
    const sortOrder = pagination.sortOrder === 'ASC' ? 1 : -1;
    themeQuery = themeQuery.sort({ [sortField]: sortOrder });

    // Apply pagination
    const page = pagination.page || 1;
    const limit = pagination.limit || 10;
    const skip = (page - 1) * limit;

    themeQuery = themeQuery.skip(skip).limit(limit);

    const results = await themeQuery.exec();

    return {
      data: this.formatThemeResults(results),
      total,
    };
  }

  /**
   * Find a single theme by ID
   */
  async findOne(id: string): Promise<any> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid theme ID format');
    }

    const result = await this.themeModel.findById(id).exec();

    if (!result) {
      throw new NotFoundException(
        `Recommendation theme with ID ${id} not found`,
      );
    }

    return this.formatThemeResult(result);
  }

  /**
   * Find theme by name
   */
  async findByName(name: string): Promise<any | null> {
    const result = await this.themeModel
      .findOne({ name, is_active: true })
      .exec();

    if (!result) {
      return null;
    }

    return this.formatThemeResult(result);
  }

  /**
   * Find active themes only
   */
  async findActive(): Promise<any[]> {
    const results = await this.themeModel
      .find({ is_active: true, status: ThemeStatus.ACTIVE })
      .sort({ created_at: -1 })
      .exec();

    return this.formatThemeResults(results);
  }

  /**
   * Update a theme
   */
  async update(
    id: string,
    updateDto: UpdateRecommendationThemeDto,
  ): Promise<any> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid theme ID format');
    }

    const updateData: any = {
      updated_at: new Date(),
    };

    // Map DTO fields to schema fields
    Object.entries(updateDto).forEach(([key, value]) => {
      if (value !== undefined) {
        switch (key) {
          case 'isActive':
            updateData.is_active = value;
            break;
          case 'previewImageUrl':
            updateData.preview_image_url = value;
            break;
          default:
            updateData[key] = value;
        }
      }
    });

    const result = await this.themeModel.findByIdAndUpdate(id, updateData, {
      new: true,
    });

    if (!result) {
      throw new NotFoundException(
        `Recommendation theme with ID ${id} not found`,
      );
    }

    return this.findOne(id);
  }

  /**
   * Soft delete a theme (set is_active to false)
   */
  async softDelete(id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid theme ID format');
    }

    const result = await this.themeModel.findByIdAndUpdate(
      id,
      {
        is_active: false,
        status: ThemeStatus.ARCHIVED,
        updated_at: new Date(),
      },
      { new: true },
    );

    if (!result) {
      throw new NotFoundException(
        `Recommendation theme with ID ${id} not found`,
      );
    }
  }

  /**
   * Hard delete a theme (permanent removal)
   */
  async remove(id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid theme ID format');
    }

    const result = await this.themeModel.findByIdAndDelete(id);

    if (!result) {
      throw new NotFoundException(
        `Recommendation theme with ID ${id} not found`,
      );
    }
  }

  /**
   * Duplicate a theme with a new name
   */
  async duplicate(id: string, newName?: string): Promise<any> {
    const existingTheme = await this.findOne(id);

    if (!existingTheme) {
      throw new NotFoundException(
        `Recommendation theme with ID ${id} not found`,
      );
    }

    const duplicateData: CreateRecommendationThemeDto = {
      name: newName || `${existingTheme.name} (Copy)`,
      version: 1,
      description: existingTheme.description,
      status: ThemeStatus.DRAFT,
      isActive: true,
      styles: existingTheme.styles,
      fonts: existingTheme.fonts,
      scripts: existingTheme.scripts,
      template: existingTheme.template,
      definitions: existingTheme.definitions,
      previewImageUrl: existingTheme.preview_image_url,
      tags: existingTheme.tags,
      metadata: existingTheme.metadata,
      author: existingTheme.author,
    };

    return this.create(duplicateData);
  }

  /**
   * Get all unique tags from themes
   */
  async getAllUniqueTags(): Promise<{ tags: string[] }> {
    try {
      const result = await this.themeModel.aggregate([
        { $match: { is_active: true } },
        { $unwind: '$tags' },
        { $group: { _id: '$tags' } },
        { $sort: { _id: 1 } },
      ]);

      const uniqueTags = result
        .map((item) => item._id)
        .filter((tag) => tag && tag.trim() !== '');

      return { tags: uniqueTags };
    } catch (error) {
      throw new BadRequestException(
        `Failed to fetch unique tags: ${error.message}`,
      );
    }
  }

  /**
   * Increment theme version
   */
  async incrementVersion(id: string): Promise<any> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid theme ID format');
    }

    const result = await this.themeModel.findByIdAndUpdate(
      id,
      { $inc: { version: 1 }, updated_at: new Date() },
      { new: true },
    );

    if (!result) {
      throw new NotFoundException(
        `Recommendation theme with ID ${id} not found`,
      );
    }

    return this.findOne(id);
  }

  /**
   * Format a single theme result
   */
  private formatThemeResult(result: any): any {
    const resultObj = result.toObject ? result.toObject() : result;
    return {
      id: resultObj._id.toString(),
      name: resultObj.name,
      version: resultObj.version,
      description: resultObj.description,
      status: resultObj.status,
      is_active: resultObj.is_active,
      styles: resultObj.styles,
      fonts: resultObj.fonts || [],
      scripts: resultObj.scripts || [],
      template: resultObj.template,
      definitions: resultObj.definitions, // Optional for backward compatibility
      preview_image_url: resultObj.preview_image_url,
      tags: resultObj.tags || [],
      metadata: resultObj.metadata || {},
      author: resultObj.author,
      created_at: resultObj.created_at,
      updated_at: resultObj.updated_at,
    };
  }

  /**
   * Format multiple theme results
   */
  private formatThemeResults(results: any[]): any[] {
    return results.map((result) => this.formatThemeResult(result));
  }

  /**
   * Preview a template with dummy data
   */
  async previewTemplate(template: string): Promise<string> {
    if (!template || !template.trim()) {
      throw new BadRequestException('Template is required');
    }

    try {
      // Register common Handlebars helpers
      this.registerHandlebarsHelpers();

      // Compile the Handlebars template
      const compiledTemplate = Handlebars.compile(template);

      // Generate dummy data
      const dummyData = this.getDummyData();

      // Render the template with dummy data
      const renderedHtml = compiledTemplate(dummyData);

      return renderedHtml;
    } catch (error) {
      throw new BadRequestException(
        `Failed to render template: ${error.message}`,
      );
    }
  }

  /**
   * Register common Handlebars helpers
   */
  private registerHandlebarsHelpers(): void {
    // Comparison helpers
    Handlebars.registerHelper('eq', (a, b) => a === b);
    Handlebars.registerHelper('ne', (a, b) => a !== b);
    Handlebars.registerHelper('lt', (a, b) => a < b);
    Handlebars.registerHelper('gt', (a, b) => a > b);
    Handlebars.registerHelper('lte', (a, b) => a <= b);
    Handlebars.registerHelper('gte', (a, b) => a >= b);

    // Logical helpers
    Handlebars.registerHelper('and', (...args) => {
      return args.slice(0, -1).every(Boolean);
    });
    Handlebars.registerHelper('or', (...args) => {
      return args.slice(0, -1).some(Boolean);
    });
    Handlebars.registerHelper('not', (value) => !value);

    // Utility helpers
    Handlebars.registerHelper('default', (value, defaultValue) => {
      return value || defaultValue;
    });
  }

  /**
   * Get dummy data for preview
   */
  private getDummyData(): any {
    return {
      city: 'San Francisco',
      for_you:
        'Based on your interests in culture, food, and outdoor activities, here are our top recommendations for your stay.',
      group_type: 'couple',
      generated_at: new Date().toISOString(),
      request_id: 'preview-123',
      reservation_id: 'res-456',
      recommendations: [
        {
          name: 'Golden Gate Bridge',
          category: 'Landmark',
          description:
            'Iconic suspension bridge spanning the Golden Gate strait, offering breathtaking views and photo opportunities.',
          image_url:
            'https://images.unsplash.com/photo-1449034446853-66c86144b0ad?w=800&h=600&fit=crop',
          rating: 4.8,
          distance: '3.2 miles',
          price_range: 'Free',
          address: 'Golden Gate Bridge, San Francisco, CA 94129',
          phone: '+1 (415) 921-5858',
          website: 'https://www.goldengate.org',
          hours: 'Open 24 hours',
          walking_duration: '50 min walk',
          special_features: ['Scenic Views', 'Photography', 'Historic Site'],
          personalization_reason:
            'Perfect for couples who love outdoor activities and iconic landmarks',
          google_place_id: 'ChIJw____96GhYARCVVwg5cT7c0',
        },
        {
          name: 'Tartine Bakery',
          category: 'Bakery & Cafe',
          description:
            'Renowned bakery famous for its artisanal bread, morning buns, and delectable pastries made from organic ingredients.',
          image_url:
            'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=800&h=600&fit=crop',
          rating: 4.6,
          distance: '1.5 miles',
          price_range: '$$',
          address: '600 Guerrero St, San Francisco, CA 94110',
          phone: '+1 (415) 487-2600',
          website: 'https://www.tartinebakery.com',
          hours: '8:00 AM - 7:00 PM',
          walking_duration: '20 min walk',
          special_features: ['Organic', 'Artisanal', 'Local Favorite'],
          personalization_reason:
            'A must-visit for food enthusiasts seeking authentic local cuisine',
        },
        {
          name: 'San Francisco Museum of Modern Art',
          category: 'Museum',
          description:
            'World-class modern and contemporary art museum featuring seven floors of galleries with works from renowned artists.',
          image_url:
            'https://images.unsplash.com/photo-1499781350541-7783f6c6a0c8?w=800&h=600&fit=crop',
          rating: 4.7,
          distance: '2.1 miles',
          price_range: '$$$',
          address: '151 3rd St, San Francisco, CA 94103',
          phone: '+1 (415) 357-4000',
          website: 'https://www.sfmoma.org',
          hours: '10:00 AM - 5:00 PM (Closed Wed)',
          walking_duration: '30 min walk',
          special_features: ['Art Gallery', 'Photography', 'Architecture'],
          personalization_reason:
            'Recommended for culture lovers and art enthusiasts',
        },
        {
          name: "Fisherman's Wharf",
          category: 'Waterfront Attraction',
          description:
            'Historic waterfront district known for seafood restaurants, souvenir shops, and sea lion viewing at Pier 39.',
          image_url:
            'https://images.unsplash.com/photo-1501594907352-04cda38ebc29?w=800&h=600&fit=crop',
          rating: 4.4,
          distance: '4.5 miles',
          price_range: '$$',
          address: 'Jefferson St, San Francisco, CA 94133',
          phone: '+1 (415) 674-7503',
          website: 'https://www.fishermanswharf.org',
          hours: 'Open 24 hours',
          walking_duration: '1 hour walk',
          special_features: ['Seafood', 'Shopping', 'Sea Lions', 'Bay Views'],
          personalization_reason:
            'Great for experiencing local seafood and waterfront atmosphere',
        },
        {
          name: 'Nopa Restaurant',
          category: 'Restaurant',
          description:
            'Contemporary American restaurant serving seasonal California cuisine in a vibrant, communal setting.',
          image_url:
            'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&h=600&fit=crop',
          rating: 4.5,
          distance: '2.8 miles',
          price_range: '$$$',
          address: '560 Divisadero St, San Francisco, CA 94117',
          phone: '+1 (415) 864-8643',
          website: 'https://www.nopasf.com',
          hours: '5:00 PM - 11:00 PM',
          walking_duration: '35 min walk',
          special_features: ['Farm-to-Table', 'Craft Cocktails', 'Romantic'],
          personalization_reason:
            'Perfect for a romantic dinner with exceptional cuisine',
        },
        {
          name: 'Dolores Park',
          category: 'Park',
          description:
            'Popular urban park with stunning city views, great for picnics, sunbathing, and people-watching.',
          image_url:
            'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=800&h=600&fit=crop',
          rating: 4.7,
          distance: '1.8 miles',
          price_range: 'Free',
          address: 'Dolores St & 19th St, San Francisco, CA 94114',
          hours: '6:00 AM - 10:00 PM',
          walking_duration: '25 min walk',
          special_features: ['City Views', 'Picnic Area', 'Dog Friendly'],
          personalization_reason:
            'Ideal for outdoor relaxation with panoramic city views',
        },
      ],
    };
  }
}
