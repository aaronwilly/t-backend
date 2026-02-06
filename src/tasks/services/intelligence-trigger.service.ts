import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { IntelligenceEventTrigger } from '../entities/intelligence-event-trigger.entity';
import { IntelligenceTriggerCondition } from '../entities/intelligence-trigger-condition.entity';
import { IntelligenceTriggerAction } from '../entities/intelligence-trigger-action.entity';
import {
  IntelligenceExecution,
  ExecutionStatus,
} from '../entities/intelligence-execution.entity';
import {
  CreateTriggerDto,
  UpdateTriggerDto,
  TriggerResponseDto,
  TriggerEventDto,
} from '../dto/intelligence-center.dto';
import { TasksService } from '../tasks.service';
import { IntelligenceWorkflowService } from './intelligence-workflow.service';

@Injectable()
export class IntelligenceTriggerService {
  private readonly logger = new Logger(IntelligenceTriggerService.name);

  constructor(
    @InjectRepository(IntelligenceEventTrigger)
    private readonly triggerRepository: Repository<IntelligenceEventTrigger>,
    @InjectRepository(IntelligenceTriggerCondition)
    private readonly conditionRepository: Repository<IntelligenceTriggerCondition>,
    @InjectRepository(IntelligenceTriggerAction)
    private readonly actionRepository: Repository<IntelligenceTriggerAction>,
    @InjectRepository(IntelligenceExecution)
    private readonly executionRepository: Repository<IntelligenceExecution>,
    private readonly tasksService: TasksService,
    private readonly workflowService: IntelligenceWorkflowService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Get all triggers
   */
  async findAll(): Promise<TriggerResponseDto[]> {
    const triggers = await this.triggerRepository.find({
      order: { created_at: 'DESC' },
    });

    return Promise.all(triggers.map((trigger) => this.mapToDto(trigger)));
  }

  /**
   * Get trigger by ID
   */
  async findOne(id: number): Promise<TriggerResponseDto> {
    const trigger = await this.triggerRepository.findOne({
      where: { id },
    });

    if (!trigger) {
      throw new NotFoundException(`Trigger with ID ${id} not found`);
    }

    return this.mapToDto(trigger);
  }

  /**
   * Create new trigger
   */
  async create(
    dto: CreateTriggerDto,
    userId: string,
  ): Promise<TriggerResponseDto> {
    // Create trigger
    const trigger = this.triggerRepository.create({
      name: dto.name,
      description: dto.description,
      trigger_event: dto.trigger_event,
      created_by: userId,
    });

    const savedTrigger = await this.triggerRepository.save(trigger);

    // Create conditions
    if (dto.conditions && dto.conditions.length > 0) {
      const conditions = dto.conditions.map((condDto) =>
        this.conditionRepository.create({
          ...condDto,
          trigger_id: savedTrigger.id,
        }),
      );
      await this.conditionRepository.save(conditions);
    }

    // Create actions
    if (dto.actions && dto.actions.length > 0) {
      const actions = dto.actions.map((actionDto) =>
        this.actionRepository.create({
          ...actionDto,
          trigger_id: savedTrigger.id,
        }),
      );
      await this.actionRepository.save(actions);
    }

    return this.findOne(savedTrigger.id);
  }

  /**
   * Update trigger
   */
  async update(id: number, dto: UpdateTriggerDto): Promise<TriggerResponseDto> {
    const trigger = await this.triggerRepository.findOne({ where: { id } });
    if (!trigger) {
      throw new NotFoundException(`Trigger with ID ${id} not found`);
    }

    // Update trigger fields
    if (dto.name !== undefined) trigger.name = dto.name;
    if (dto.description !== undefined) trigger.description = dto.description;
    if (dto.trigger_event !== undefined)
      trigger.trigger_event = dto.trigger_event;
    if (dto.is_active !== undefined) trigger.is_active = dto.is_active;

    await this.triggerRepository.save(trigger);

    // Update conditions if provided
    if (dto.conditions) {
      await this.conditionRepository.delete({ trigger_id: id });
      const conditions = dto.conditions.map((condDto) =>
        this.conditionRepository.create({
          ...condDto,
          trigger_id: id,
        }),
      );
      await this.conditionRepository.save(conditions);
    }

    // Update actions if provided
    if (dto.actions) {
      await this.actionRepository.delete({ trigger_id: id });
      const actions = dto.actions.map((actionDto) =>
        this.actionRepository.create({
          ...actionDto,
          trigger_id: id,
        }),
      );
      await this.actionRepository.save(actions);
    }

    return this.findOne(id);
  }

  /**
   * Delete trigger
   */
  async delete(id: number): Promise<void> {
    const trigger = await this.triggerRepository.findOne({ where: { id } });
    if (!trigger) {
      throw new NotFoundException(`Trigger with ID ${id} not found`);
    }

    await this.triggerRepository.remove(trigger);
  }

  /**
   * Toggle trigger active status
   */
  async toggle(id: number): Promise<TriggerResponseDto> {
    const trigger = await this.triggerRepository.findOne({ where: { id } });
    if (!trigger) {
      throw new NotFoundException(`Trigger with ID ${id} not found`);
    }

    trigger.is_active = !trigger.is_active;
    await this.triggerRepository.save(trigger);

    return this.findOne(id);
  }

  /**
   * Process trigger event (MAIN INTELLIGENCE LOGIC)
   */
  async processEvent(eventDto: TriggerEventDto): Promise<any> {
    this.logger.log(`Processing event: ${JSON.stringify(eventDto)}`);

    // Find all active triggers for this event
    const triggers = await this.triggerRepository.find({
      where: {
        trigger_event: eventDto.event,
        is_active: true,
      },
    });

    const results = [];

    for (const trigger of triggers) {
      try {
        // Fetch conditions and actions
        const conditions = await this.conditionRepository.find({
          where: { trigger_id: trigger.id },
        });
        const actions = await this.actionRepository.find({
          where: { trigger_id: trigger.id },
        });

        // Evaluate conditions
        const conditionsMet = await this.evaluateConditions(
          conditions,
          eventDto.data,
        );
        this.logger.log(`Conditions met: ${conditionsMet}`);
        if (conditionsMet) {
          // Execute actions
          const tasksCreated = await this.executeActions(
            actions,
            eventDto.data,
          );

          // Log execution
          await this.logExecution(
            trigger.id,
            eventDto.data,
            true,
            tasksCreated,
          );

          // Update trigger stats
          await this.triggerRepository.update(trigger.id, {
            execution_count: () => 'execution_count + 1',
            last_triggered_at: new Date(),
          });

          results.push({
            trigger_id: trigger.id,
            trigger_name: trigger.name,
            conditions_met: true,
            tasks_created: tasksCreated,
          });
        } else {
          await this.logExecution(trigger.id, eventDto.data, false, []);
        }
      } catch (error) {
        this.logger.error(`Error processing trigger ${trigger.id}:`, error);
        await this.logExecution(
          trigger.id,
          eventDto.data,
          false,
          [],
          error.message,
        );
      }
    }

    return {
      event: eventDto.event,
      triggers_evaluated: triggers.length,
      triggers_executed: results.length,
      results,
    };
  }

  /**
   * Evaluate conditions
   */
  private async evaluateConditions(
    conditions: IntelligenceTriggerCondition[],
    data: any,
  ): Promise<boolean> {
    if (conditions.length === 0) return true;

    for (const condition of conditions) {
      const fieldValue = this.getFieldValue(data, condition.field_name);

      // Prioritize value_json for array-based operators, then value_number, then value_text
      let conditionValue;
      if (condition.value_json !== null && condition.value_json !== undefined) {
        conditionValue = condition.value_json;
      } else if (condition.value_number !== null) {
        conditionValue = condition.value_number;
      } else {
        conditionValue = condition.value_text;
      }

      this.logger.log(
        `Condition: field="${condition.field_name}", operator="${condition.operator}", value=${JSON.stringify(conditionValue)}, fieldValue=${fieldValue}`,
      );

      if (
        !this.evaluateCondition(fieldValue, condition.operator, conditionValue)
      ) {
        return false;
      }
    }

    return true;
  }

  /**
   * Evaluate single condition
   */
  private evaluateCondition(
    fieldValue: any,
    operator: string,
    conditionValue: any,
  ): boolean {
    this.logger.log(
      `Evaluating condition: ${fieldValue} ${operator} ${JSON.stringify(conditionValue)}`,
    );

    switch (operator) {
      case '=':
        return fieldValue == conditionValue;
      case '!=':
        return fieldValue != conditionValue;
      case '>':
        return Number(fieldValue) > Number(conditionValue);
      case '<':
        return Number(fieldValue) < Number(conditionValue);
      case '>=':
        return Number(fieldValue) >= Number(conditionValue);
      case '<=':
        return Number(fieldValue) <= Number(conditionValue);
      case 'contains':
        return String(fieldValue)
          .toLowerCase()
          .includes(String(conditionValue).toLowerCase());
      case 'in':
        try {
          // Parse JSON if it's a string
          const inArray =
            typeof conditionValue === 'string'
              ? JSON.parse(conditionValue)
              : conditionValue;
          const result = Array.isArray(inArray) && inArray.includes(fieldValue);
          this.logger.log(
            `  → Checking if "${fieldValue}" is in ${JSON.stringify(inArray)}: ${result}`,
          );
          return result;
        } catch (error) {
          this.logger.error(
            `Error parsing 'in' condition value: ${conditionValue}`,
            error,
          );
          return false;
        }
      case 'not_in':
        try {
          // Parse JSON if it's a string
          const notInArray =
            typeof conditionValue === 'string'
              ? JSON.parse(conditionValue)
              : conditionValue;
          const result =
            Array.isArray(notInArray) && !notInArray.includes(fieldValue);
          this.logger.log(
            `  → Checking if "${fieldValue}" is NOT in ${JSON.stringify(notInArray)}: ${result}`,
          );
          return result;
        } catch (error) {
          this.logger.error(
            `Error parsing 'not_in' condition value: ${conditionValue}`,
            error,
          );
          return false;
        }
      default:
        return false;
    }
  }

  /**
   * Execute actions
   */
  private async executeActions(
    actions: IntelligenceTriggerAction[],
    eventData: any,
  ): Promise<number[]> {
    const createdTaskIds: number[] = [];

    // Enrich event data with additional details for placeholder replacement
    const enrichedData = await this.enrichEventData(eventData);

    for (const action of actions) {
      try {
        if (action.action_type === 'create_workflow' && action.workflow_id) {
          // Get workflow and create tasks
          const workflow = await this.workflowService.findOne(
            action.workflow_id,
          );

          for (const step of workflow.steps) {
            // Replace placeholders in task name and description
            const taskName = this.replacePlaceholders(
              step.task_name,
              enrichedData,
            );
            const taskDescription = this.replacePlaceholders(
              step.task_description,
              enrichedData,
            );

            const taskDto: any = {
              name: taskName,
              description: taskDescription,
              category: step.category,
              subcategory: step.subcategory,
              priority: step.priority,
              tags: step.tags?.join(','),
              link_id: eventData.reservation_id || eventData.id,
              task_parent: this.determineTaskParent(eventData),
              assigned_user_id: eventData.assigned_user_id,
              due_date: this.calculateDueDate(action, eventData),
              start_date: this.calculateStartDate(action, eventData),
              auto_generated: true,
            };

            const createdTask = await this.tasksService.createTask(taskDto);
            createdTaskIds.push(createdTask.id);
          }

          // Increment workflow usage
          await this.workflowService.incrementUsageCount(action.workflow_id);
        } else if (action.action_type === 'create_single_task') {
          // Create single task from config
          const taskConfig = action.task_config;

          // Replace placeholders in task config
          const taskName = this.replacePlaceholders(
            taskConfig.name,
            enrichedData,
          );
          const taskDescription = this.replacePlaceholders(
            taskConfig.description,
            enrichedData,
          );

          const taskDto: any = {
            ...taskConfig,
            name: taskName,
            description: taskDescription,
            link_id: eventData.reservation_id || eventData.id,
            task_parent: this.determineTaskParent(eventData),
            due_date: this.calculateDueDate(action, eventData),
            start_date: this.calculateStartDate(action, eventData),
            auto_generated: true,
          };

          const createdTask = await this.tasksService.createTask(taskDto);
          createdTaskIds.push(createdTask.id);
        }
      } catch (error) {
        this.logger.error(`Error executing action:`, error);
      }
    }

    return createdTaskIds;
  }

  /**
   * Get execution history
   */
  async getExecutions(triggerId: number, limit = 50): Promise<any[]> {
    const executions = await this.executionRepository.find({
      where: { trigger_id: triggerId },
      order: { executed_at: 'DESC' },
      take: limit,
    });

    return executions;
  }

  /**
   * Enrich event data with additional details from database
   * This is used for placeholder replacement
   */
  private async enrichEventData(eventData: any): Promise<any> {
    const enriched = { ...eventData };

    try {
      // If we have a reservation_id, fetch full reservation details
      if (eventData.reservation_id) {
        const query = `
          SELECT 
            r.reservation_id,
            r.name as guest_first_name,
            r.sur_name as guest_last_name,
            r.email as guest_email,
            r.phone as guest_phone,
            r.date_from,
            r.date_to,
            r.number_of_guests,
            r.nightly_rate,
            r.channel_name,
            r.property_id,
            r.multiunit_id,
            ma.listing_name as property_name,
            aa.internal_name as internal_name,
            aa.address as property_address,
            r.channel_name
          FROM reservations r
          LEFT JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id
          LEFT JOIN apartment_attributes aa ON r.property_id = aa.internal_name
          WHERE r.reservation_id = ?
          LIMIT 1
        `;

        const result = await this.dataSource.query(query, [
          eventData.reservation_id,
        ]);

        if (result && result.length > 0) {
          const res = result[0];

          // Enrich with reservation details
          enriched.guest_first_name = res.guest_first_name;
          enriched.guest_last_name = res.guest_last_name;
          enriched.guest_name =
            `${res.guest_first_name || ''} ${res.guest_last_name || ''}`.trim();
          enriched.Guest_Name = enriched.guest_name; // Alternative format
          enriched.guest_email = res.guest_email;
          enriched.guest_phone = res.guest_phone;
          enriched.property_name =
            res.property_name || res.internal_name || res.property_id;
          enriched.Property = enriched.property_name; // Alternative format
          enriched.property_address = res.property_address;
          enriched.channel_name = res.channel_name || eventData.channel_name;
          enriched.date_from = res.date_from;
          enriched.date_to = res.date_to;
          enriched.number_of_guests = res.number_of_guests;
          enriched.nightly_rate = res.nightly_rate;
        }
      }

      // Add formatted dates
      if (eventData.created_at || eventData.createdDateTime) {
        const date = new Date(
          eventData.created_at || eventData.createdDateTime,
        );
        enriched.review_date = date.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
      }

      // Ensure overall_rating is present
      if (eventData.overall_rating !== undefined) {
        enriched.overall_rating = eventData.overall_rating;
      } else if (eventData.rating !== undefined) {
        enriched.overall_rating = eventData.rating;
      }
    } catch (error) {
      this.logger.error('Error enriching event data:', error);
    }

    return enriched;
  }

  /**
   * Replace placeholders in text with actual values from enriched data
   * Supports formats: [placeholder], [Placeholder Name], etc.
   */
  private replacePlaceholders(text: string, data: any): string {
    if (!text) return text;

    // Find all placeholders in format [placeholder]
    const placeholderRegex = /\[([^\]]+)\]/g;

    return text.replace(placeholderRegex, (match, placeholderKey) => {
      // Try exact match first (case-sensitive)
      if (data[placeholderKey] !== undefined && data[placeholderKey] !== null) {
        return String(data[placeholderKey]);
      }

      // Try case-insensitive match
      const lowerKey = placeholderKey.toLowerCase();
      for (const key in data) {
        if (key.toLowerCase() === lowerKey) {
          return data[key] !== undefined && data[key] !== null
            ? String(data[key])
            : match;
        }
      }

      // Try with underscores (convert spaces to underscores)
      const underscoreKey = placeholderKey.replace(/\s+/g, '_').toLowerCase();
      for (const key in data) {
        if (key.toLowerCase() === underscoreKey) {
          return data[key] !== undefined && data[key] !== null
            ? String(data[key])
            : match;
        }
      }

      // If no match found, keep the placeholder as is
      this.logger.warn(
        `Placeholder [${placeholderKey}] not found in event data. Available keys: ${Object.keys(data).join(', ')}`,
      );
      return match;
    });
  }

  /**
   * Helper methods
   */
  private getFieldValue(data: any, fieldPath: string): any {
    const parts = fieldPath.split('.');
    let value = data;
    for (const part of parts) {
      value = value?.[part];
    }
    return value;
  }

  private determineTaskParent(eventData: any): string {
    if (eventData.reservation_id) return 'reservation';
    if (eventData.building_id) return 'building';
    if (eventData.city_id) return 'city';
    return undefined;
  }

  private calculateDueDate(
    action: IntelligenceTriggerAction,
    eventData: any,
  ): string {
    const now = new Date();
    let baseDate = now;

    if (action.timing_relative_to === 'before_checkin' && eventData.date_from) {
      baseDate = new Date(eventData.date_from);
    } else if (
      action.timing_relative_to === 'after_checkin' &&
      eventData.date_from
    ) {
      baseDate = new Date(eventData.date_from);
    } else if (
      action.timing_relative_to === 'before_checkout' &&
      eventData.date_to
    ) {
      baseDate = new Date(eventData.date_to);
    } else if (
      action.timing_relative_to === 'after_checkout' &&
      eventData.date_to
    ) {
      baseDate = new Date(eventData.date_to);
    }

    if (action.timing_offset_value && action.timing_offset_unit) {
      const offset = this.getMilliseconds(
        action.timing_offset_value,
        action.timing_offset_unit,
      );
      baseDate = new Date(baseDate.getTime() + offset);
    }

    return baseDate.toISOString();
  }

  private calculateStartDate(
    action: IntelligenceTriggerAction,
    eventData: any,
  ): string {
    return this.calculateDueDate(action, eventData);
  }

  private getMilliseconds(value: number, unit: string): number {
    const multipliers = {
      minutes: 60 * 1000,
      hours: 60 * 60 * 1000,
      days: 24 * 60 * 60 * 1000,
      weeks: 7 * 24 * 60 * 60 * 1000,
    };
    return value * (multipliers[unit] || 0);
  }

  private async logExecution(
    triggerId: number,
    triggerData: any,
    conditionsMet: boolean,
    tasksCreated: number[],
    errorMessage?: string,
  ): Promise<void> {
    await this.executionRepository.save({
      trigger_id: triggerId,
      trigger_data: triggerData,
      conditions_met: conditionsMet,
      tasks_created: tasksCreated,
      execution_status: errorMessage
        ? ExecutionStatus.FAILED
        : tasksCreated.length > 0
          ? ExecutionStatus.SUCCESS
          : ExecutionStatus.PARTIAL,
      error_message: errorMessage,
    });
  }

  private async mapToDto(
    trigger: IntelligenceEventTrigger,
  ): Promise<TriggerResponseDto> {
    // Manually fetch related data
    const conditions = await this.conditionRepository.find({
      where: { trigger_id: trigger.id },
      order: { condition_order: 'ASC' },
    });

    const actions = await this.actionRepository.find({
      where: { trigger_id: trigger.id },
      order: { action_order: 'ASC' },
    });

    return {
      id: trigger.id,
      name: trigger.name,
      description: trigger.description,
      trigger_event: trigger.trigger_event,
      is_active: trigger.is_active,
      execution_count: trigger.execution_count,
      last_triggered_at: trigger.last_triggered_at,
      created_by: trigger.created_by,
      created_at: trigger.created_at,
      updated_at: trigger.updated_at,
      conditions: conditions.map((c) => ({
        field_name: c.field_name,
        operator: c.operator,
        value_text: c.value_text,
        value_number: c.value_number,
        value_json: c.value_json,
        condition_order: c.condition_order,
      })),
      actions: actions.map((a) => ({
        action_type: a.action_type,
        workflow_id: a.workflow_id,
        task_config: a.task_config,
        timing_offset_value: a.timing_offset_value,
        timing_offset_unit: a.timing_offset_unit,
        timing_relative_to: a.timing_relative_to,
        action_order: a.action_order,
      })),
    };
  }
}
