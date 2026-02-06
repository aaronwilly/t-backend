import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CreateFactCategoryDto } from '../dto/create-category.dto';
import { UpdateFactCategoryDto } from '../dto/update-category.dto';
import { FactCategory } from '../schemas/fact-category.schema';

@Injectable()
export class FactCategoryService {
  constructor(
    @InjectModel(FactCategory.name, 'listings')
    private factCategoryModel: Model<FactCategory>,
  ) {}

  async create(createFactCategoryDto: CreateFactCategoryDto): Promise<any> {
    try {
      const {
        name,
        description,
        isActive = true,
        order = 0,
      } = createFactCategoryDto;

      // Check if category name already exists
      const existingCategory = await this.factCategoryModel.findOne({ name });

      if (existingCategory) {
        throw new BadRequestException('Category name already exists');
      }

      const categoryData = {
        name,
        description,
        is_active: isActive,
        order,
      };

      const createdCategory = new this.factCategoryModel(categoryData);
      const result = await createdCategory.save();

      return this.findOne(result._id.toString());
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(
        `Failed to create category: ${error.message}`,
      );
    }
  }

  async findAll(): Promise<any[]> {
    const results = await this.factCategoryModel
      .find({})
      .sort({ order: 1, name: 1 })
      .exec();

    return this.formatCategoryResults(results);
  }

  async findOne(id: string): Promise<any> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid category ID format');
    }

    const result = await this.factCategoryModel.findById(id);

    if (!result) {
      throw new NotFoundException(`Category with ID ${id} not found`);
    }

    return this.formatCategoryResults([result])[0];
  }

  async update(
    id: string,
    updateFactCategoryDto: UpdateFactCategoryDto,
  ): Promise<any> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid category ID format');
    }

    // Check if new name already exists (if name is being updated)
    if (updateFactCategoryDto.name) {
      const existingCategory = await this.factCategoryModel.findOne({
        name: updateFactCategoryDto.name,
        _id: { $ne: new Types.ObjectId(id) },
      });

      if (existingCategory) {
        throw new BadRequestException('Category name already exists');
      }
    }

    const updateData: any = {
      updated_at: new Date(),
    };

    // Build update object
    Object.entries(updateFactCategoryDto).forEach(([key, value]) => {
      if (value !== undefined) {
        switch (key) {
          case 'isActive':
            updateData.is_active = value;
            break;
          case 'order':
            updateData.order = value;
            break;
          default:
            updateData[key] = value;
        }
      }
    });

    const result = await this.factCategoryModel.findByIdAndUpdate(
      id,
      updateData,
      {
        new: true,
      },
    );

    if (!result) {
      throw new NotFoundException(`Category with ID ${id} not found`);
    }

    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid category ID format');
    }

    const result = await this.factCategoryModel.findByIdAndDelete(id);

    if (!result) {
      throw new NotFoundException(`Category with ID ${id} not found`);
    }
  }

  private formatCategoryResults(results: any[]): any[] {
    return results.map((result) => {
      const resultObj = result.toObject ? result.toObject() : result;
      return {
        id: resultObj._id.toString(),
        name: resultObj.name,
        description: resultObj.description,
        is_active: resultObj.is_active,
        order: resultObj.order,
        created_at: resultObj.created_at,
        updated_at: resultObj.updated_at,
      };
    });
  }
}
