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
import { ZendeskFactsService } from './zendesk-facts.service';
import { CreateZendeskFactDto } from './dto/create-zendesk-fact.dto';
import { UpdateZendeskFactDto } from './dto/update-zendesk-fact.dto';
import { QueryFactsByIdsDto } from './dto/query-facts-by-ids.dto';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiTags('zendesk-facts')
@Controller('zendesk-facts')
export class ZendeskFactsController {
  constructor(private readonly zendeskFactsService: ZendeskFactsService) {}

  @Post()
  create(@Body() createZendeskFactDto: CreateZendeskFactDto) {
    return this.zendeskFactsService.create(createZendeskFactDto);
  }

  @Get()
  findAll() {
    return this.zendeskFactsService.findAll();
  }

  @Get('by-ids')
  @ApiOperation({
    summary: 'Get facts by IDs',
    description:
      'Retrieve facts filtered by question IDs, city ID, multi-unit IDs, building ID, and listing IDs',
  })
  @ApiResponse({
    status: 200,
    description: 'Facts retrieved successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad request - invalid parameters',
  })
  findByIds(@Query() queryFactsByIdsDto: QueryFactsByIdsDto) {
    return this.zendeskFactsService.findByIds(queryFactsByIdsDto);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.zendeskFactsService.findOne(+id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateZendeskFactDto: UpdateZendeskFactDto,
  ) {
    return this.zendeskFactsService.update(+id, updateZendeskFactDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.zendeskFactsService.remove(+id);
  }
}
