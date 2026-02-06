import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Menu, MenuDocument } from './schemas/menu.schema';
import { CreateMenuDto } from './dto/create-menu.dto';
import { UpdateMenuDto } from './dto/update-menu.dto';

@Injectable()
export class MenuService {
  constructor(
    @InjectModel(Menu.name, 'listings') private menuModel: Model<MenuDocument>,
  ) {}

  async create(createMenuDto: CreateMenuDto): Promise<Menu> {
    const createdMenu = new this.menuModel(createMenuDto);
    return createdMenu.save();
  }

  async findAll(): Promise<Menu[]> {
    return this.menuModel.find().sort({ order: 1, category: 1 }).exec();
  }

  async findActive(): Promise<Menu[]> {
    return this.menuModel
      .find({ active: true })
      .sort({ order: 1, category: 1 })
      .exec();
  }

  async findByCategory(category: string): Promise<Menu[]> {
    return this.menuModel
      .find({ category, active: true })
      .sort({ order: 1 })
      .exec();
  }

  async findOne(id: string): Promise<Menu> {
    return this.menuModel.findById(id).exec();
  }

  async update(id: string, updateMenuDto: UpdateMenuDto): Promise<Menu> {
    return this.menuModel
      .findByIdAndUpdate(id, updateMenuDto, { new: true })
      .exec();
  }

  async remove(id: string): Promise<Menu> {
    return this.menuModel.findByIdAndDelete(id).exec();
  }

  async getNavigationData(): Promise<Menu[]> {
    return this.findActive();
  }

  async searchMenus(query: string, limit: number = 10): Promise<Menu[]> {
    const searchQuery = query.toLowerCase();
    return this.menuModel
      .find({
        active: true,
        $or: [
          { title: { $regex: searchQuery, $options: 'i' } },
          { category: { $regex: searchQuery, $options: 'i' } },
          { description: { $regex: searchQuery, $options: 'i' } },
        ],
      })
      .sort({ order: 1, category: 1 })
      .limit(limit)
      .exec();
  }

  async seedMenus(menuData: any[]) {
    // Clear existing menus
    await this.menuModel.deleteMany({});

    // Insert new menu data
    const menus = await this.menuModel.insertMany(menuData);
    return menus;
  }
}
