import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  HttpStatus,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiResponse,
  ApiOperation,
  ApiQuery,
} from '@nestjs/swagger';
import { ZendeskCitiesService } from './zendesk-cities.service';
import { MultiUnitTasksService } from './multi-unit-tasks.service';
import { CleaningTasksAiChatService } from './cleaning-tasks-ai-chat.service';
import { AiInstructionService } from './ai-instruction.service';
import { BreezewayService } from './breezeway.service';
import { CreateZendeskCityDto } from './dto/create-zendesk-city.dto';
import { UpdateZendeskCityDto } from './dto/update-zendesk-city.dto';
import { CleaningTasksAiChatDto } from './dto/cleaning-tasks-ai-chat.dto';
import { CreateAiInstructionDto } from './dto/create-ai-instruction.dto';
import { UpdateAiInstructionDto } from './dto/update-ai-instruction.dto';
import { AiInstructionResponseDto } from './dto/ai-instruction-response.dto';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import { CitiesWithBreezewayResponseDto } from './dto/cities-with-breezeway-response.dto';

@ApiTags('Zendesk Cities')
@ApiBearerAuth()
@UseGuards(JwtSimplifiedGuard)
@Controller('zendesk-cities')
export class ZendeskCitiesController {
  constructor(
    private readonly zendeskCitiesService: ZendeskCitiesService,
    private readonly multiUnitTasksService: MultiUnitTasksService,
    private readonly cleaningTasksAiChatService: CleaningTasksAiChatService,
    private readonly aiInstructionService: AiInstructionService,
    private readonly breezewayService: BreezewayService,
  ) {}

  // AI Instructions Management
  @Post('ai-instructions')
  @ApiOperation({
    summary: 'Create a new AI instruction',
    description:
      'Add a new instruction for AI-based cleaning task assignment logic',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'AI instruction created successfully',
    type: AiInstructionResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid instruction data',
  })
  async createAiInstruction(
    @Body() createAiInstructionDto: CreateAiInstructionDto,
  ): Promise<AiInstructionResponseDto> {
    return await this.aiInstructionService.create(createAiInstructionDto);
  }

  @Get('ai-instructions')
  @ApiOperation({
    summary: 'Get all AI instructions',
    description: 'Retrieve all AI instructions for cleaning task assignments',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'AI instructions retrieved successfully',
    type: [AiInstructionResponseDto],
  })
  async findAllAiInstructions(): Promise<AiInstructionResponseDto[]> {
    return await this.aiInstructionService.findAll();
  }

  @Get('ai-instructions/:id')
  @ApiOperation({
    summary: 'Get AI instruction by ID',
    description: 'Retrieve a specific AI instruction by its ID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'AI instruction retrieved successfully',
    type: AiInstructionResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'AI instruction not found',
  })
  async findOneAiInstruction(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<AiInstructionResponseDto> {
    return await this.aiInstructionService.findOne(id);
  }

  @Patch('ai-instructions/:id')
  @ApiOperation({
    summary: 'Update AI instruction',
    description:
      'Update an existing AI instruction for cleaning task assignments',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'AI instruction updated successfully',
    type: AiInstructionResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'AI instruction not found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid update data',
  })
  async updateAiInstruction(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateAiInstructionDto: UpdateAiInstructionDto,
  ): Promise<AiInstructionResponseDto> {
    return await this.aiInstructionService.update(id, updateAiInstructionDto);
  }

  @Delete('ai-instructions/:id')
  @ApiOperation({
    summary: 'Delete AI instruction',
    description: 'Remove an AI instruction from the system',
  })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'AI instruction deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'AI instruction not found',
  })
  async removeAiInstruction(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return await this.aiInstructionService.remove(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new city' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'City created successfully',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data',
  })
  async create(
    @Body() createZendeskCityDto: CreateZendeskCityDto,
  ): Promise<any> {
    return await this.zendeskCitiesService.create(createZendeskCityDto);
  }

  @Get()
  @ApiOperation({ summary: 'Get all cities' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'List of all cities',
  })
  async findAll(): Promise<any[]> {
    return await this.zendeskCitiesService.findAll();
  }

  @Get('with-breezeway')
  @ApiOperation({
    summary: 'Get all cities with Breezeway users, companies, and properties',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Cities with Breezeway data',
    type: CitiesWithBreezewayResponseDto,
  })
  async getCitiesWithBreezeway(
    @Query('expanded') expanded?: boolean,
  ): Promise<CitiesWithBreezewayResponseDto> {
    return await this.zendeskCitiesService.getCitiesWithBreezewayUsers(
      expanded,
    );
  }

  @Get('breezeway-tasks/:propertyId')
  @ApiOperation({ summary: 'Get Breezeway tasks by property ID' })
  @ApiQuery({
    name: 'start',
    description: 'Start date (YYYY-MM-DD)',
    example: '2024-01-01',
  })
  @ApiQuery({
    name: 'end',
    description: 'End date (YYYY-MM-DD)',
    example: '2024-01-31',
  })
  @ApiQuery({
    name: 'department',
    description: 'Department filter',
    example: 'cleaning',
    required: false,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Breezeway tasks for the property',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid parameters',
  })
  async getBreezewayTasksByPropertyId(
    @Param('propertyId') propertyId: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Query('department') department: string = 'all',
  ): Promise<any[]> {
    return await this.zendeskCitiesService.getBreezewayTasksByPropertyId(
      propertyId,
      start,
      end,
      department,
    );
  }

  @Post('cleaning-tasks/ai-chat')
  @ApiOperation({
    summary: 'Generate AI chat suggestions for cleaning tasks',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'AI-generated chat suggestion for cleaning tasks',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid parameters',
  })
  async generateCleaningTaskChatSuggestion(
    @Body() cleaningTasksAiChatDto: CleaningTasksAiChatDto,
  ): Promise<string> {
    return await this.cleaningTasksAiChatService.generateCleaningTaskChatSuggestion(
      cleaningTasksAiChatDto,
    );
  }

  @Get('multi-unit-tasks/departure-clean')
  @ApiOperation({
    summary: 'Get departure clean tasks for multi-unit properties',
  })
  @ApiQuery({
    name: 'multiUnitIds',
    description: 'Comma-separated list of multi-unit IDs',
    example: 'NH301P,NH302P',
  })
  @ApiQuery({
    name: 'start',
    description: 'Start date (YYYY-MM-DD)',
    example: '2024-01-01',
  })
  @ApiQuery({
    name: 'end',
    description: 'End date (YYYY-MM-DD)',
    example: '2024-01-31',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Departure clean tasks for multi-units',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid parameters',
  })
  async getDepartureCleanTasksForMultiUnits(
    @Query('multiUnitIds') multiUnitIds: string,
    @Query('start') start: string,
    @Query('end') end: string,
  ): Promise<any[]> {
    const multiUnitIdsArray = multiUnitIds.split(',').map((id) => id.trim());
    return await this.multiUnitTasksService.getDepartureCleanTasksForMultiUnits(
      multiUnitIdsArray,
      start,
      end,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a city by ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'City found',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'City not found',
  })
  async findOne(@Param('id', ParseIntPipe) id: number): Promise<any> {
    return await this.zendeskCitiesService.findOne(id);
  }

  @Get(':id/breezeway-users')
  @ApiOperation({ summary: 'Get Breezeway users assigned to a specific city' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Breezeway users for the city',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'City not found',
  })
  async getBreezewayUsersForCity(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<any[]> {
    return await this.zendeskCitiesService.getBreezewayUsersForCity(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a city' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'City updated successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'City not found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data',
  })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateZendeskCityDto: UpdateZendeskCityDto,
  ): Promise<any> {
    return await this.zendeskCitiesService.update(id, updateZendeskCityDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a city' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'City deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'City not found',
  })
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return await this.zendeskCitiesService.remove(id);
  }

  @Post('update-task-assignees/:taskId')
  @ApiOperation({
    summary: 'Update task assignees',
    description: 'Update the assignees of a specific task by its ID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Task assignees updated successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data',
  })
  async updateTaskAssignees(
    @Param('taskId', ParseIntPipe) taskId: number,
    @Body() updateAssigneesDto: { assignees: string[] },
  ): Promise<any> {
    return await this.breezewayService.updateTaskAssignees(
      taskId,
      updateAssigneesDto.assignees.map((id) => parseInt(id)),
    );
  }
}
