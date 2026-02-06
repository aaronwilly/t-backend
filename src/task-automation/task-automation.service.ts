import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  TaskAutomationLog,
  ScheduleType,
  AutomationLogStatus,
  TaskAutomationCriteria,
  TaskAutomationActions,
} from './entities/task-automation-rule.entity';
import {
  CreateTaskAutomationRuleDto,
  UpdateTaskAutomationRuleDto,
  TaskAutomationRuleDto,
  ExecuteRuleResponseDto,
} from './dto/task-automation-rule.dto';

@Injectable()
export class TaskAutomationService {
  private readonly logger = new Logger(TaskAutomationService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Create a new automation rule
   */
  async createRule(
    dto: CreateTaskAutomationRuleDto,
  ): Promise<TaskAutomationRuleDto> {
    const result = await this.dataSource.query(
      `INSERT INTO task_automation_rules 
       (name, description, is_active, criteria, actions, schedule_type, custom_cron, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dto.name,
        dto.description || null,
        dto.is_active ?? true,
        JSON.stringify(dto.criteria),
        JSON.stringify(dto.actions),
        dto.schedule_type || ScheduleType.DAILY,
        dto.custom_cron || null,
        dto.created_by || null,
      ],
    );

    const ruleId = result.insertId;
    return this.getRuleById(ruleId);
  }

  /**
   * Get all automation rules
   */
  async getRules(activeOnly = false): Promise<TaskAutomationRuleDto[]> {
    const query = activeOnly
      ? 'SELECT * FROM task_automation_rules WHERE is_active = TRUE ORDER BY id DESC'
      : 'SELECT * FROM task_automation_rules ORDER BY id DESC';

    const rules = await this.dataSource.query(query);
    return rules.map((rule) => this.mapRuleToDto(rule));
  }

  /**
   * Get a single automation rule by ID
   */
  async getRuleById(id: number): Promise<TaskAutomationRuleDto> {
    const rules = await this.dataSource.query(
      'SELECT * FROM task_automation_rules WHERE id = ?',
      [id],
    );

    if (!rules || rules.length === 0) {
      throw new NotFoundException(`Automation rule with ID ${id} not found`);
    }

    return this.mapRuleToDto(rules[0]);
  }

  /**
   * Update an automation rule
   */
  async updateRule(
    id: number,
    dto: UpdateTaskAutomationRuleDto,
  ): Promise<TaskAutomationRuleDto> {
    const existing = await this.getRuleById(id);

    const updates: string[] = [];
    const params: any[] = [];

    if (dto.name !== undefined) {
      updates.push('name = ?');
      params.push(dto.name);
    }
    if (dto.description !== undefined) {
      updates.push('description = ?');
      params.push(dto.description);
    }
    if (dto.is_active !== undefined) {
      updates.push('is_active = ?');
      params.push(dto.is_active);
    }
    if (dto.criteria !== undefined) {
      updates.push('criteria = ?');
      params.push(JSON.stringify(dto.criteria));
    }
    if (dto.actions !== undefined) {
      updates.push('actions = ?');
      params.push(JSON.stringify(dto.actions));
    }
    if (dto.schedule_type !== undefined) {
      updates.push('schedule_type = ?');
      params.push(dto.schedule_type);
    }
    if (dto.custom_cron !== undefined) {
      updates.push('custom_cron = ?');
      params.push(dto.custom_cron);
    }

    if (updates.length > 0) {
      params.push(id);
      await this.dataSource.query(
        `UPDATE task_automation_rules SET ${updates.join(', ')} WHERE id = ?`,
        params,
      );
    }

    return this.getRuleById(id);
  }

  /**
   * Delete an automation rule
   */
  async deleteRule(id: number): Promise<void> {
    await this.getRuleById(id); // Check if exists
    await this.dataSource.query(
      'DELETE FROM task_automation_rules WHERE id = ?',
      [id],
    );
  }

  /**
   * Execute a specific automation rule manually
   */
  async executeRule(ruleId: number): Promise<ExecuteRuleResponseDto> {
    const rule = await this.getRuleById(ruleId);
    const startTime = Date.now();

    try {
      this.logger.log(
        `🤖 Executing automation rule: ${rule.name} (ID: ${ruleId})`,
      );

      // Build query to find matching tasks
      const { query, params } = this.buildMatchingTasksQuery(rule.criteria);

      const matchedTasks = await this.dataSource.query(query, params);
      const matchedCount = matchedTasks.length;

      this.logger.log(
        `📊 Found ${matchedCount} tasks matching criteria for rule: ${rule.name}`,
      );

      if (matchedCount === 0) {
        const duration = Date.now() - startTime;
        await this.logExecution(
          ruleId,
          rule.name,
          0,
          0,
          AutomationLogStatus.SUCCESS,
          duration,
          [],
        );
        await this.updateRuleStats(ruleId, 0, 0);

        return {
          success: true,
          rule_id: ruleId,
          rule_name: rule.name,
          matched_count: 0,
          updated_count: 0,
          execution_duration_ms: duration,
          updated_task_ids: [],
        };
      }

      // Apply actions to matched tasks
      const taskIds = matchedTasks.map((t) => t.ID);
      const updatedCount = await this.applyActionsToTasks(
        taskIds,
        rule.actions,
      );

      const duration = Date.now() - startTime;

      // Log execution
      await this.logExecution(
        ruleId,
        rule.name,
        matchedCount,
        updatedCount,
        AutomationLogStatus.SUCCESS,
        duration,
        taskIds,
      );

      // Update rule statistics
      await this.updateRuleStats(ruleId, matchedCount, updatedCount);

      this.logger.log(
        `✅ Rule "${rule.name}" completed: ${updatedCount}/${matchedCount} tasks updated in ${duration}ms`,
      );

      return {
        success: true,
        rule_id: ruleId,
        rule_name: rule.name,
        matched_count: matchedCount,
        updated_count: updatedCount,
        execution_duration_ms: duration,
        updated_task_ids: taskIds,
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      const errorMessage = error.message || 'Unknown error';

      this.logger.error(
        `❌ Error executing rule "${rule.name}": ${errorMessage}`,
        error.stack,
      );

      await this.logExecution(
        ruleId,
        rule.name,
        0,
        0,
        AutomationLogStatus.ERROR,
        duration,
        [],
        errorMessage,
      );

      await this.dataSource.query(
        'UPDATE task_automation_rules SET last_error = ? WHERE id = ?',
        [errorMessage, ruleId],
      );

      return {
        success: false,
        rule_id: ruleId,
        rule_name: rule.name,
        matched_count: 0,
        updated_count: 0,
        error: errorMessage,
        execution_duration_ms: duration,
        updated_task_ids: [],
      };
    }
  }

  /**
   * Execute all active automation rules (called by cron jobs)
   */
  async executeAllActiveRules(
    scheduleType?: ScheduleType,
  ): Promise<ExecuteRuleResponseDto[]> {
    let query = 'SELECT * FROM task_automation_rules WHERE is_active = TRUE';
    const params: any[] = [];

    if (scheduleType) {
      query += ' AND schedule_type = ?';
      params.push(scheduleType);
    }

    const rules = await this.dataSource.query(query, params);

    this.logger.log(
      `🔄 Executing ${rules.length} automation rules (schedule: ${scheduleType || 'all'})`,
    );

    const results: ExecuteRuleResponseDto[] = [];

    for (const rule of rules) {
      try {
        const result = await this.executeRule(rule.id);
        results.push(result);
      } catch (error) {
        this.logger.error(
          `Failed to execute rule ${rule.id}: ${error.message}`,
        );
        results.push({
          success: false,
          rule_id: rule.id,
          rule_name: rule.name,
          matched_count: 0,
          updated_count: 0,
          error: error.message,
          execution_duration_ms: 0,
          updated_task_ids: [],
        });
      }
    }

    return results;
  }

  /**
   * Build SQL query to find tasks matching criteria
   */
  private buildMatchingTasksQuery(criteria: TaskAutomationCriteria): {
    query: string;
    params: any[];
  } {
    const conditions: string[] = [];
    const params: any[] = [];

    // Category filter
    if (criteria.category) {
      conditions.push('category = ?');
      params.push(criteria.category);
    }

    // Subcategory filter
    if (criteria.subcategory) {
      conditions.push('subcategory = ?');
      params.push(criteria.subcategory);
    }

    // Tags contains ALL
    if (criteria.tags_contains && criteria.tags_contains.length > 0) {
      criteria.tags_contains.forEach((tag) => {
        conditions.push('JSON_CONTAINS(tags, ?)');
        params.push(JSON.stringify(tag));
      });
    }

    // Tags contains ANY
    if (criteria.tags_contains_any && criteria.tags_contains_any.length > 0) {
      const tagConditions = criteria.tags_contains_any.map(
        () => 'JSON_CONTAINS(tags, ?)',
      );
      conditions.push(`(${tagConditions.join(' OR ')})`);
      criteria.tags_contains_any.forEach((tag) => {
        params.push(JSON.stringify(tag));
      });
    }

    // Priority filter
    if (criteria.priority) {
      conditions.push('priority = ?');
      params.push(criteria.priority);
    }

    if (criteria.priority_not) {
      conditions.push('priority != ?');
      params.push(criteria.priority_not);
    }

    // Status filter
    if (criteria.status) {
      conditions.push('status = ?');
      params.push(criteria.status);
    }

    if (criteria.status_not_in && criteria.status_not_in.length > 0) {
      const placeholders = criteria.status_not_in.map(() => '?').join(',');
      conditions.push(`status NOT IN (${placeholders})`);
      params.push(...criteria.status_not_in);
    }

    // Engagement status filter
    if (criteria.engagement_status) {
      conditions.push('engagement_status = ?');
      params.push(criteria.engagement_status);
    }

    // Task parent filter
    if (criteria.task_parent) {
      conditions.push('task_parent = ?');
      params.push(criteria.task_parent);
    }

    // Assigned user filter
    if (criteria.assigned_user_id) {
      conditions.push('assigned_user_id = ?');
      params.push(criteria.assigned_user_id);
    }

    // Due date filters
    if (criteria.due_date_days_past) {
      conditions.push('due_date < DATE_SUB(NOW(), INTERVAL ? DAY)');
      params.push(criteria.due_date_days_past);
    }

    if (criteria.due_date_hours_past) {
      conditions.push('due_date < DATE_SUB(NOW(), INTERVAL ? HOUR)');
      params.push(criteria.due_date_hours_past);
    }

    if (criteria.due_date_days_future) {
      conditions.push('due_date <= DATE_ADD(NOW(), INTERVAL ? DAY)');
      params.push(criteria.due_date_days_future);
    }

    // Updated at filter
    if (criteria.updated_at_days_past) {
      conditions.push('updated_at < DATE_SUB(NOW(), INTERVAL ? DAY)');
      params.push(criteria.updated_at_days_past);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `SELECT ID, link_id, task_parent, assigned_user_id, priority, 
                          description, status, engagement_status, name, subcategory, tags, 
                          due_date, start_date, category, created_at, updated_at
                   FROM tasks ${whereClause}`;

    return { query, params };
  }

  /**
   * Apply actions to a list of tasks
   */
  private async applyActionsToTasks(
    taskIds: number[],
    actions: TaskAutomationActions,
  ): Promise<number> {
    const updates: string[] = [];
    const params: any[] = [];
    // Status update
    if (actions.update_status) {
      updates.push('status = ?');
      params.push(actions.update_status);
    }

    // Priority update
    if (actions.update_priority) {
      updates.push('priority = ?');
      params.push(actions.update_priority);
    }

    // Engagement status update
    if (actions.update_engagement_status) {
      updates.push('engagement_status = ?');
      params.push(actions.update_engagement_status);
    }

    // Assigned user update
    if (actions.update_assigned_user) {
      updates.push('assigned_user_id = ?');
      params.push(actions.update_assigned_user);
    }

    // Tags management (simplified - would need more complex logic for add/remove)
    if (actions.add_tags && actions.add_tags.length > 0) {
      // This is a simplified version - in production, you'd want to merge tags properly
      const tagsToAdd = JSON.stringify(actions.add_tags);
      this.logger.warn(`Tag addition not fully implemented yet: ${tagsToAdd}`);
    }

    if (updates.length === 0) {
      this.logger.warn('No updates to apply');
      return 0;
    }

    // Add updated_at
    updates.push('updated_at = NOW()');

    // Build the UPDATE query
    const placeholders = taskIds.map(() => '?').join(',');
    params.push(...taskIds);
    const updateQuery = `UPDATE tasks SET ${updates.join(', ')} WHERE id IN (${placeholders})`;
    const result = await this.dataSource.query(updateQuery, params);
    // Add comments if specified
    if (actions.add_comment) {
      await this.addAutomationComments(taskIds, actions.add_comment);
    }

    return result.affectedRows || taskIds.length;
  }

  /**
   * Add automation comments to tasks
   */
  private async addAutomationComments(
    taskIds: number[],
    commentText: string,
  ): Promise<void> {
    const values = taskIds
      .map(() => '(?, ?, ?, ?, ?, ?, NOW(), NOW())')
      .join(',');
    const params = taskIds.flatMap((taskId) => [
      taskId,
      commentText,
      'company', // parent_type
      'Hyatus', // link_id
      'system', // user_id
      'system@automation', // user_email
    ]);

    await this.dataSource.query(
      `INSERT INTO task_comments (task_id, content, parent_type, link_id, user_id, user_email, created_at, updated_at) 
       VALUES ${values}`,
      params,
    );
  }

  /**
   * Log rule execution
   */
  private async logExecution(
    ruleId: number,
    ruleName: string,
    matchedCount: number,
    updatedCount: number,
    status: AutomationLogStatus,
    durationMs: number,
    updatedTaskIds: number[],
    errorMessage?: string,
  ): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO task_automation_logs 
       (rule_id, rule_name, execution_time, matched_count, updated_count, status, 
        error_message, execution_duration_ms, updated_task_ids)
       VALUES (?, ?, NOW(), ?, ?, ?, ?, ?, ?)`,
      [
        ruleId,
        ruleName,
        matchedCount,
        updatedCount,
        status,
        errorMessage || null,
        durationMs,
        JSON.stringify(updatedTaskIds),
      ],
    );
  }

  /**
   * Update rule statistics after execution
   */
  private async updateRuleStats(
    ruleId: number,
    matchedCount: number,
    updatedCount: number,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE task_automation_rules 
       SET last_run_at = NOW(),
           last_run_matched_count = ?,
           last_run_updated_count = ?,
           total_runs = total_runs + 1,
           total_tasks_updated = total_tasks_updated + ?,
           last_error = NULL
       WHERE id = ?`,
      [matchedCount, updatedCount, updatedCount, ruleId],
    );
  }

  /**
   * Get execution logs for a rule
   */
  async getRuleLogs(ruleId: number, limit = 50): Promise<TaskAutomationLog[]> {
    const logs = await this.dataSource.query(
      'SELECT * FROM task_automation_logs WHERE rule_id = ? ORDER BY execution_time DESC LIMIT ?',
      [ruleId, limit],
    );

    return logs.map((log) => ({
      ...log,
      updated_task_ids:
        typeof log.updated_task_ids === 'string'
          ? JSON.parse(log.updated_task_ids)
          : log.updated_task_ids,
    }));
  }

  /**
   * Get all recent execution logs
   */
  async getAllLogs(limit = 100): Promise<TaskAutomationLog[]> {
    const logs = await this.dataSource.query(
      'SELECT * FROM task_automation_logs ORDER BY execution_time DESC LIMIT ?',
      [limit],
    );

    return logs.map((log) => ({
      ...log,
      updated_task_ids:
        typeof log.updated_task_ids === 'string'
          ? JSON.parse(log.updated_task_ids)
          : log.updated_task_ids,
    }));
  }

  /**
   * Map database row to DTO
   */
  private mapRuleToDto(rule: any): TaskAutomationRuleDto {
    return {
      ...rule,
      criteria:
        typeof rule.criteria === 'string'
          ? JSON.parse(rule.criteria)
          : rule.criteria,
      actions:
        typeof rule.actions === 'string'
          ? JSON.parse(rule.actions)
          : rule.actions,
      is_active: Boolean(rule.is_active),
    };
  }

  // ==================== CRON JOBS ====================

  /**
   * Run every 5 minutes
   */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async runEvery5MinutesRules() {
    this.logger.log('⏰ Running 5-minute automation rules');
    await this.executeAllActiveRules(ScheduleType.EVERY_5_MINUTES);
  }

  /**
   * Run hourly
   */
  @Cron(CronExpression.EVERY_HOUR)
  async runHourlyRules() {
    this.logger.log('⏰ Running hourly automation rules');
    await this.executeAllActiveRules(ScheduleType.HOURLY);
  }

  /**
   * Run daily at 2 AM
   */
  @Cron('0 2 * * *')
  async runDailyRules() {
    this.logger.log('⏰ Running daily automation rules');
    await this.executeAllActiveRules(ScheduleType.DAILY);
  }
}
