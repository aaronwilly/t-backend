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
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { TaskAutomationService } from './task-automation.service';
import {
  CreateTaskAutomationRuleDto,
  UpdateTaskAutomationRuleDto,
  TaskAutomationRuleDto,
  TaskAutomationRulesResponseDto,
  ExecuteRuleResponseDto,
  TaskAutomationLogsResponseDto,
} from './dto/task-automation-rule.dto';

@ApiTags('Task Automation')
@Controller('task-automation')
export class TaskAutomationController {
  constructor(private readonly automationService: TaskAutomationService) {}

  /**
   * Create a new automation rule
   * POST /task-automation/rules
   */
  @Post('rules')
  @ApiOperation({ summary: 'Create a new task automation rule' })
  @ApiResponse({
    status: 201,
    description: 'Rule created successfully',
    type: TaskAutomationRuleDto,
  })
  async createRule(
    @Body() dto: CreateTaskAutomationRuleDto,
  ): Promise<TaskAutomationRuleDto> {
    return this.automationService.createRule(dto);
  }

  /**
   * Get all automation rules
   * GET /task-automation/rules
   */
  @Get('rules')
  @ApiOperation({ summary: 'Get all automation rules' })
  @ApiQuery({ name: 'active_only', required: false, type: Boolean })
  @ApiResponse({
    status: 200,
    description: 'Rules retrieved successfully',
    type: TaskAutomationRulesResponseDto,
  })
  async getRules(
    @Query('active_only') activeOnly?: string,
  ): Promise<TaskAutomationRulesResponseDto> {
    const rules = await this.automationService.getRules(activeOnly === 'true');
    return {
      rules,
      total: rules.length,
    };
  }

  /**
   * Get a single automation rule by ID
   * GET /task-automation/rules/:id
   */
  @Get('rules/:id')
  @ApiOperation({ summary: 'Get a specific automation rule' })
  @ApiParam({ name: 'id', description: 'Rule ID' })
  @ApiResponse({
    status: 200,
    description: 'Rule retrieved successfully',
    type: TaskAutomationRuleDto,
  })
  @ApiResponse({ status: 404, description: 'Rule not found' })
  async getRuleById(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<TaskAutomationRuleDto> {
    return this.automationService.getRuleById(id);
  }

  /**
   * Update an automation rule
   * PUT /task-automation/rules/:id
   */
  @Put('rules/:id')
  @ApiOperation({ summary: 'Update an automation rule' })
  @ApiParam({ name: 'id', description: 'Rule ID' })
  @ApiResponse({
    status: 200,
    description: 'Rule updated successfully',
    type: TaskAutomationRuleDto,
  })
  @ApiResponse({ status: 404, description: 'Rule not found' })
  async updateRule(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTaskAutomationRuleDto,
  ): Promise<TaskAutomationRuleDto> {
    return this.automationService.updateRule(id, dto);
  }

  /**
   * Delete an automation rule
   * DELETE /task-automation/rules/:id
   */
  @Delete('rules/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an automation rule' })
  @ApiParam({ name: 'id', description: 'Rule ID' })
  @ApiResponse({ status: 204, description: 'Rule deleted successfully' })
  @ApiResponse({ status: 404, description: 'Rule not found' })
  async deleteRule(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.automationService.deleteRule(id);
  }

  /**
   * Execute a specific automation rule manually
   * POST /task-automation/rules/:id/execute
   */
  @Post('rules/:id/execute')
  @ApiOperation({ summary: 'Manually execute a specific automation rule' })
  @ApiParam({ name: 'id', description: 'Rule ID' })
  @ApiResponse({
    status: 200,
    description: 'Rule executed successfully',
    type: ExecuteRuleResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Rule not found' })
  async executeRule(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ExecuteRuleResponseDto> {
    return this.automationService.executeRule(id);
  }

  /**
   * Execute all active automation rules manually
   * POST /task-automation/execute-all
   */
  @Post('execute-all')
  @ApiOperation({ summary: 'Execute all active automation rules' })
  @ApiQuery({
    name: 'schedule_type',
    required: false,
    description: 'Filter by schedule type',
  })
  @ApiResponse({
    status: 200,
    description: 'All rules executed',
    type: [ExecuteRuleResponseDto],
  })
  async executeAllRules(
    @Query('schedule_type') scheduleType?: string,
  ): Promise<ExecuteRuleResponseDto[]> {
    return this.automationService.executeAllActiveRules(scheduleType as any);
  }

  /**
   * Get execution logs for a specific rule
   * GET /task-automation/rules/:id/logs
   */
  @Get('rules/:id/logs')
  @ApiOperation({ summary: 'Get execution logs for a specific rule' })
  @ApiParam({ name: 'id', description: 'Rule ID' })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Maximum number of logs to return',
  })
  @ApiResponse({
    status: 200,
    description: 'Logs retrieved successfully',
    type: TaskAutomationLogsResponseDto,
  })
  async getRuleLogs(
    @Param('id', ParseIntPipe) id: number,
    @Query('limit') limit?: string,
  ): Promise<TaskAutomationLogsResponseDto> {
    const logs = await this.automationService.getRuleLogs(
      id,
      limit ? parseInt(limit) : 50,
    );
    return {
      logs,
      total: logs.length,
    };
  }

  /**
   * Get all recent execution logs
   * GET /task-automation/logs
   */
  @Get('logs')
  @ApiOperation({ summary: 'Get all recent execution logs' })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Maximum number of logs to return',
  })
  @ApiResponse({
    status: 200,
    description: 'Logs retrieved successfully',
    type: TaskAutomationLogsResponseDto,
  })
  async getAllLogs(
    @Query('limit') limit?: string,
  ): Promise<TaskAutomationLogsResponseDto> {
    const logs = await this.automationService.getAllLogs(
      limit ? parseInt(limit) : 100,
    );
    return {
      logs,
      total: logs.length,
    };
  }

  /**
   * Toggle rule active status
   * POST /task-automation/rules/:id/toggle
   */
  @Post('rules/:id/toggle')
  @ApiOperation({ summary: 'Toggle a rule active/inactive status' })
  @ApiParam({ name: 'id', description: 'Rule ID' })
  @ApiResponse({
    status: 200,
    description: 'Rule status toggled',
    type: TaskAutomationRuleDto,
  })
  async toggleRule(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<TaskAutomationRuleDto> {
    const rule = await this.automationService.getRuleById(id);
    return this.automationService.updateRule(id, {
      is_active: !rule.is_active,
    });
  }
}
