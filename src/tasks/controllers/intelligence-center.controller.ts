import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { GetUser } from '../../decorators/get-user.decorator';
import { IntelligenceWorkflowService } from '../services/intelligence-workflow.service';
import { IntelligenceTriggerService } from '../services/intelligence-trigger.service';
import { IntelligenceAIService } from '../services/intelligence-ai.service';
import {
  CreateWorkflowDto,
  UpdateWorkflowDto,
  WorkflowResponseDto,
  CreateTriggerDto,
  UpdateTriggerDto,
  TriggerResponseDto,
  IntelligenceStatsDto,
  DetectDuplicatesDto,
  DuplicateGroupDto,
  TriggerEventDto,
} from '../dto/intelligence-center.dto';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';

@ApiTags('Task Intelligence Center')
@Controller('tasks/intelligence')
@UseGuards(JwtSimplifiedGuard)
@ApiBearerAuth()
export class IntelligenceCenterController {
  constructor(
    private readonly workflowService: IntelligenceWorkflowService,
    private readonly triggerService: IntelligenceTriggerService,
    private readonly aiService: IntelligenceAIService,
  ) {}

  // ==================== DASHBOARD ====================

  @Get('stats')
  @ApiOperation({
    summary: '📊 Get Intelligence Center Dashboard Statistics',
    description:
      'Get overview stats for workflows, triggers, executions, and AI insights',
  })
  @ApiResponse({ status: 200, type: IntelligenceStatsDto })
  async getStats(): Promise<IntelligenceStatsDto> {
    return this.aiService.getStats();
  }

  // ==================== WORKFLOWS ====================

  @Get('workflows')
  @ApiOperation({
    summary: '📋 List All Workflows',
    description: 'Get all multi-task workflow templates',
  })
  @ApiResponse({ status: 200, type: [WorkflowResponseDto] })
  async listWorkflows(): Promise<WorkflowResponseDto[]> {
    return this.workflowService.findAll();
  }

  @Post('workflows')
  @ApiOperation({
    summary: '✨ Create Workflow',
    description: 'Create a new multi-task workflow template',
  })
  @ApiResponse({ status: 201, type: WorkflowResponseDto })
  async createWorkflow(
    @Body() dto: CreateWorkflowDto,
    @GetUser() user: any,
  ): Promise<WorkflowResponseDto> {
    return this.workflowService.create(dto, user?.email);
  }

  @Get('workflows/:id')
  @ApiOperation({
    summary: '🔍 Get Workflow Details',
    description: 'Get workflow by ID',
  })
  @ApiParam({ name: 'id', description: 'Workflow ID' })
  @ApiResponse({ status: 200, type: WorkflowResponseDto })
  @ApiResponse({ status: 404, description: 'Workflow not found' })
  async getWorkflow(@Param('id') id: string): Promise<WorkflowResponseDto> {
    return this.workflowService.findOne(Number(id));
  }

  @Put('workflows/:id')
  @ApiOperation({
    summary: '✏️ Update Workflow',
    description: 'Update existing workflow',
  })
  @ApiParam({ name: 'id', description: 'Workflow ID' })
  @ApiResponse({ status: 200, type: WorkflowResponseDto })
  async updateWorkflow(
    @Param('id') id: string,
    @Body() dto: UpdateWorkflowDto,
  ): Promise<WorkflowResponseDto> {
    return this.workflowService.update(Number(id), dto);
  }

  @Delete('workflows/:id')
  @ApiOperation({
    summary: '🗑️ Delete Workflow',
    description: 'Delete a workflow',
  })
  @ApiParam({ name: 'id', description: 'Workflow ID' })
  @ApiResponse({ status: 204, description: 'Workflow deleted' })
  async deleteWorkflow(@Param('id') id: string): Promise<void> {
    return this.workflowService.delete(Number(id));
  }

  @Patch('workflows/:id/toggle')
  @ApiOperation({
    summary: '🔄 Toggle Workflow Status',
    description: 'Activate/deactivate workflow',
  })
  @ApiParam({ name: 'id', description: 'Workflow ID' })
  @ApiResponse({ status: 200, type: WorkflowResponseDto })
  async toggleWorkflow(@Param('id') id: string): Promise<WorkflowResponseDto> {
    return this.workflowService.toggle(Number(id));
  }

  // ==================== TRIGGERS ====================

  @Get('triggers')
  @ApiOperation({
    summary: '⚡ List All Triggers',
    description: 'Get all event-based automation triggers',
  })
  @ApiResponse({ status: 200, type: [TriggerResponseDto] })
  async listTriggers(): Promise<TriggerResponseDto[]> {
    return this.triggerService.findAll();
  }

  @Post('triggers')
  @ApiOperation({
    summary: '🎯 Create Trigger',
    description: 'Create a new event-based trigger for automatic task creation',
  })
  @ApiResponse({ status: 201, type: TriggerResponseDto })
  async createTrigger(
    @Body() dto: CreateTriggerDto,
    @GetUser() user: any,
  ): Promise<TriggerResponseDto> {
    return this.triggerService.create(dto, user?.email);
  }

  @Get('triggers/:id')
  @ApiOperation({
    summary: '🔍 Get Trigger Details',
    description: 'Get trigger by ID',
  })
  @ApiParam({ name: 'id', description: 'Trigger ID' })
  @ApiResponse({ status: 200, type: TriggerResponseDto })
  async getTrigger(@Param('id') id: string): Promise<TriggerResponseDto> {
    return this.triggerService.findOne(Number(id));
  }

  @Put('triggers/:id')
  @ApiOperation({
    summary: '✏️ Update Trigger',
    description: 'Update existing trigger',
  })
  @ApiParam({ name: 'id', description: 'Trigger ID' })
  @ApiResponse({ status: 200, type: TriggerResponseDto })
  async updateTrigger(
    @Param('id') id: string,
    @Body() dto: UpdateTriggerDto,
  ): Promise<TriggerResponseDto> {
    return this.triggerService.update(Number(id), dto);
  }

  @Delete('triggers/:id')
  @ApiOperation({
    summary: '🗑️ Delete Trigger',
    description: 'Delete a trigger',
  })
  @ApiParam({ name: 'id', description: 'Trigger ID' })
  @ApiResponse({ status: 204, description: 'Trigger deleted' })
  async deleteTrigger(@Param('id') id: string): Promise<void> {
    return this.triggerService.delete(Number(id));
  }

  @Patch('triggers/:id/toggle')
  @ApiOperation({
    summary: '🔄 Toggle Trigger Status',
    description: 'Activate/deactivate trigger',
  })
  @ApiParam({ name: 'id', description: 'Trigger ID' })
  @ApiResponse({ status: 200, type: TriggerResponseDto })
  async toggleTrigger(@Param('id') id: string): Promise<TriggerResponseDto> {
    return this.triggerService.toggle(Number(id));
  }

  @Get('triggers/:id/executions')
  @ApiOperation({
    summary: '📜 Get Execution History',
    description: 'Get execution history for a trigger',
  })
  @ApiParam({ name: 'id', description: 'Trigger ID' })
  @ApiResponse({ status: 200, description: 'Execution history' })
  async getExecutions(
    @Param('id') id: string,
    @Query('limit') limit: number = 50,
  ): Promise<any[]> {
    return this.triggerService.getExecutions(Number(id), Number(limit));
  }

  // ==================== TRIGGER PROCESSING ====================

  @Post('trigger/event')
  @ApiOperation({
    summary: '🚀 Process Event',
    description:
      'Trigger automation based on an event (for webhooks or manual triggers)',
  })
  @ApiResponse({ status: 200, description: 'Event processed successfully' })
  async processEvent(@Body() eventDto: TriggerEventDto): Promise<any> {
    return this.triggerService.processEvent(eventDto);
  }

  // ==================== AI FEATURES ====================

  @Post('ai/detect-duplicates')
  @ApiOperation({
    summary: '🔍 Detect Duplicate Tasks',
    description: 'Use AI to identify potentially duplicate or similar tasks',
  })
  @ApiResponse({ status: 200, type: [DuplicateGroupDto] })
  async detectDuplicates(
    @Body() dto: DetectDuplicatesDto,
  ): Promise<DuplicateGroupDto[]> {
    return this.aiService.detectDuplicates(dto);
  }

  @Post('ai/identify-patterns')
  @ApiOperation({
    summary: '📈 Identify Task Patterns',
    description:
      'Analyze task patterns to suggest improvements and automation opportunities',
  })
  @ApiResponse({ status: 200, description: 'Pattern analysis results' })
  async identifyPatterns(): Promise<any> {
    return this.aiService.identifyPatterns();
  }
}
