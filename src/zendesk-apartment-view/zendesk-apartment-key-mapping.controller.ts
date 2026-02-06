import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiBody,
  ApiParam,
  ApiBearerAuth,
} from '@nestjs/swagger';
import {
  CreateKeyMappingDto,
  UpdateKeyMappingDto,
} from './dto/create-key-mapping.dto';
import { BulkDeleteDto } from './dto/bulk-delete.dto';
import { ZendeskApartmentKeyMappingService } from './zendesk-apartment-key-mapping.service';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';

@ApiTags('KeyMapping')
@ApiBearerAuth()
@UseGuards(JwtSimplifiedGuard)
@Controller('zendesk-key-mapping')
export class ZendeskApartmentKeyMappingController {
  constructor(
    private readonly zendeskApartmentKeyMappingService: ZendeskApartmentKeyMappingService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get all key mappings' })
  @ApiResponse({ status: 200, description: 'Returns all key mappings' })
  getAllMappings() {
    return this.zendeskApartmentKeyMappingService.getAllMappings();
  }

  @Post()
  @ApiOperation({ summary: 'Create a new key mapping' })
  @ApiResponse({ status: 201, description: 'Key mapping created successfully' })
  createMapping(@Body() body: CreateKeyMappingDto) {
    return this.zendeskApartmentKeyMappingService.createMapping(
      body.internal_name,
      body.keycafe_key,
      body.key_id,
    );
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a key mapping by ID' })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 200, description: 'Key mapping updated successfully' })
  updateMapping(@Param('id') id: string, @Body() body: UpdateKeyMappingDto) {
    return this.zendeskApartmentKeyMappingService.updateMapping(
      id,
      body.internal_name,
      body.keycafe_key,
      body.key_id,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a key mapping by ID' })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 200, description: 'Key mapping deleted successfully' })
  deleteMapping(@Param('id') id: string) {
    return this.zendeskApartmentKeyMappingService.deleteMapping(id);
  }

  @Post('bulk-delete')
  @ApiOperation({ summary: 'Bulk delete key mappings by IDs' })
  @ApiBody({
    type: BulkDeleteDto,
  })
  @ApiResponse({ status: 200, description: 'Mappings deleted successfully' })
  bulkDelete(@Body() body: BulkDeleteDto) {
    return this.zendeskApartmentKeyMappingService.bulkDelete(body.ids);
  }

  @Get('options')
  @ApiOperation({
    summary: 'Get available internal names and keycafe keys for mapping',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns available internal names and key options',
  })
  getAvailableMappingOptions() {
    return this.zendeskApartmentKeyMappingService.getAvailableMappingOptions();
  }

  @Get('keys')
  @ApiOperation({ summary: 'Get all keys' })
  async getKeys() {
    return this.zendeskApartmentKeyMappingService.getKeys();
  }
}
