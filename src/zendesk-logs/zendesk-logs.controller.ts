import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  ParseIntPipe,
  NotFoundException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
} from '@nestjs/swagger';
import { ZendeskLogsService } from './zendesk-logs.service';
import {
  GetLogsQueryDto,
  CreateLogDto,
  UpdateLogDto,
  LogResponseDto,
  PaginatedLogsResponseDto,
  DropdownOptionsDto,
} from './dto/logs.dto';

@ApiTags('Zendesk Logs')
@Controller('zendesk-logs')
export class ZendeskLogsController {
  constructor(private readonly zendeskLogsService: ZendeskLogsService) {}

  @Get()
  @ApiOperation({
    summary: 'Get logs with filtering and pagination',
    description:
      'Retrieve logs with various filters including log type, key type, date range, and search functionality',
  })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved logs',
    type: PaginatedLogsResponseDto,
  })
  async getLogs(
    @Query() query: GetLogsQueryDto,
  ): Promise<PaginatedLogsResponseDto> {
    return this.zendeskLogsService.getLogs(query);
  }

  @Get('dropdown-options')
  @ApiOperation({
    summary: 'Get dropdown options for filters',
    description:
      'Retrieve available log types and key types for filter dropdowns',
  })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved dropdown options',
    type: DropdownOptionsDto,
  })
  async getDropdownOptions(): Promise<DropdownOptionsDto> {
    return this.zendeskLogsService.getDropdownOptions();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get log by ID',
    description: 'Retrieve a specific log entry by its ID',
  })
  @ApiParam({
    name: 'id',
    description: 'Log ID',
    type: 'number',
  })
  @ApiResponse({
    status: 200,
    description: 'Log retrieved successfully',
    type: LogResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Log not found',
  })
  async getLogById(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<LogResponseDto> {
    const log = await this.zendeskLogsService.getLogById(id);
    if (!log) {
      throw new NotFoundException(`Log with ID ${id} not found`);
    }
    return log;
  }

  @Post()
  @ApiOperation({
    summary: 'Create a new log entry',
    description: 'Create a new log entry with the provided data',
  })
  @ApiResponse({
    status: 201,
    description: 'Log created successfully',
    type: LogResponseDto,
  })
  async createLog(@Body() createLogDto: CreateLogDto): Promise<LogResponseDto> {
    return this.zendeskLogsService.createLog(createLogDto);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Update a log entry',
    description: 'Update an existing log entry by its ID',
  })
  @ApiParam({
    name: 'id',
    description: 'Log ID',
    type: 'number',
  })
  @ApiResponse({
    status: 200,
    description: 'Log updated successfully',
    type: LogResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Log not found',
  })
  async updateLog(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateLogDto: UpdateLogDto,
  ): Promise<LogResponseDto> {
    const log = await this.zendeskLogsService.updateLog(id, updateLogDto);
    if (!log) {
      throw new NotFoundException(`Log with ID ${id} not found`);
    }
    return log;
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a log entry',
    description: 'Delete an existing log entry by its ID',
  })
  @ApiParam({
    name: 'id',
    description: 'Log ID',
    type: 'number',
  })
  @ApiResponse({
    status: 200,
    description: 'Log deleted successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Log not found',
  })
  async deleteLog(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ message: string }> {
    const deleted = await this.zendeskLogsService.deleteLog(id);
    if (!deleted) {
      throw new NotFoundException(`Log with ID ${id} not found`);
    }
    return { message: 'Log deleted successfully' };
  }
}
