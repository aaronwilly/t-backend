import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
} from '@nestjs/common';
import { FactCategoryService } from '../services/category.service';
import { CreateFactCategoryDto } from '../dto/create-category.dto';
import { UpdateFactCategoryDto } from '../dto/update-category.dto';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';

@Controller('fact-categories')
@UseGuards(JwtSimplifiedGuard)
export class FactCategoryController {
  constructor(private readonly factCategoryService: FactCategoryService) {}

  @Post()
  create(@Body() createFactCategoryDto: CreateFactCategoryDto) {
    return this.factCategoryService.create(createFactCategoryDto);
  }

  @Get()
  findAll() {
    return this.factCategoryService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.factCategoryService.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateFactCategoryDto: UpdateFactCategoryDto,
  ) {
    return this.factCategoryService.update(id, updateFactCategoryDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.factCategoryService.remove(id);
  }
}
