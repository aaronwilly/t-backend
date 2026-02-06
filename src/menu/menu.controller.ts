import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from '@nestjs/common';
import { MenuService } from './menu.service';
import { CreateMenuDto } from './dto/create-menu.dto';
import { UpdateMenuDto } from './dto/update-menu.dto';

@Controller('menu')
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  @Post()
  create(@Body() createMenuDto: CreateMenuDto) {
    return this.menuService.create(createMenuDto);
  }

  @Get()
  findAll(@Query('active') active?: string) {
    if (active === 'true') {
      return this.menuService.findActive();
    }
    return this.menuService.findAll();
  }

  @Get('navigation')
  getNavigationData() {
    return this.menuService.getNavigationData();
  }

  @Get('search')
  searchMenus(@Query('q') query: string, @Query('limit') limit?: number) {
    return this.menuService.searchMenus(query, limit);
  }

  @Get('category/:category')
  findByCategory(@Param('category') category: string) {
    return this.menuService.findByCategory(category);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.menuService.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateMenuDto: UpdateMenuDto) {
    return this.menuService.update(id, updateMenuDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.menuService.remove(id);
  }

  @Post('seed')
  seedMenus(@Body() menuData: any[]) {
    return this.menuService.seedMenus(menuData);
  }
}
