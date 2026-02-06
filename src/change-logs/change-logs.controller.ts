import { Controller, Get, Query, Param, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { ChangeLogsService } from './change-logs.service';
import {
  QueryChangeLogsDto,
  ChangeLogsPaginatedResponseDto,
} from './dto/query-change-logs.dto';
import { TableName } from './dto/log-change.dto';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';

@ApiTags('Change Logs')
@UseGuards(JwtSimplifiedGuard)
@Controller('change-logs')
export class ChangeLogsController {
  constructor(private readonly changeLogsService: ChangeLogsService) {}

  @Get()
  @ApiOperation({
    summary: 'Query change logs with filters',
    description:
      'Get paginated change logs for apartment_attributes, multiunit_attributes, buildings, and listings with various filters. ' +
      'Use the "search" parameter to search across record ID, field name, old value, new value, and changed by fields.',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description:
      'Search across multiple fields (record ID, field name, old value, new value, changed by)',
    example: 'BE101C',
  })
  @ApiResponse({
    status: 200,
    description: 'Paginated change logs',
    type: ChangeLogsPaginatedResponseDto,
  })
  async queryChangeLogs(
    @Query() query: QueryChangeLogsDto,
  ): Promise<ChangeLogsPaginatedResponseDto> {
    return this.changeLogsService.queryChangeLogs(query);
  }

  @Get('recent')
  @ApiOperation({
    summary: 'Get recent changes across all tables',
    description: 'Get the most recent changes (default: last 100)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Number of recent changes to retrieve',
    example: 100,
  })
  @ApiResponse({
    status: 200,
    description: 'Recent change logs',
  })
  async getRecentChanges(@Query('limit') limit?: number) {
    return this.changeLogsService.getRecentChanges(limit ? +limit : 100);
  }

  @Get(':tableName/:recordId')
  @ApiOperation({
    summary: 'Get change history for a specific record',
    description:
      'Get all changes for a specific apartment, multiunit, building, or listing',
  })
  @ApiParam({
    name: 'tableName',
    enum: TableName,
    description: 'Table name',
    example: 'apartment_attributes',
  })
  @ApiParam({
    name: 'recordId',
    description: 'Record ID (internal_name, multiunit_id, etc.)',
    example: 'BE101C',
  })
  @ApiResponse({
    status: 200,
    description: 'Change history for the record',
  })
  async getRecordHistory(
    @Param('tableName') tableName: TableName,
    @Param('recordId') recordId: string,
  ) {
    return this.changeLogsService.getRecordHistory(tableName, recordId);
  }
}
