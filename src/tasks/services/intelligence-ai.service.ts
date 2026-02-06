import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { IntelligenceWorkflow } from '../entities/intelligence-workflow.entity';
import { IntelligenceEventTrigger } from '../entities/intelligence-event-trigger.entity';
import {
  IntelligenceExecution,
  ExecutionStatus,
} from '../entities/intelligence-execution.entity';
import {
  IntelligenceAIMetric,
  MetricType,
} from '../entities/intelligence-ai-metric.entity';
import {
  IntelligenceStatsDto,
  DetectDuplicatesDto,
  DuplicateGroupDto,
} from '../dto/intelligence-center.dto';

@Injectable()
export class IntelligenceAIService {
  private readonly logger = new Logger(IntelligenceAIService.name);

  constructor(
    @InjectRepository(IntelligenceWorkflow)
    private readonly workflowRepository: Repository<IntelligenceWorkflow>,
    @InjectRepository(IntelligenceEventTrigger)
    private readonly triggerRepository: Repository<IntelligenceEventTrigger>,
    @InjectRepository(IntelligenceExecution)
    private readonly executionRepository: Repository<IntelligenceExecution>,
    @InjectRepository(IntelligenceAIMetric)
    private readonly metricRepository: Repository<IntelligenceAIMetric>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Get dashboard statistics
   */
  async getStats(): Promise<IntelligenceStatsDto> {
    const [
      totalWorkflows,
      activeWorkflows,
      totalTriggers,
      activeTriggers,
      totalExecutions,
      successfulExecutions,
    ] = await Promise.all([
      this.workflowRepository.count(),
      this.workflowRepository.count({ where: { is_active: true } }),
      this.triggerRepository.count(),
      this.triggerRepository.count({ where: { is_active: true } }),
      this.executionRepository.count(),
      this.executionRepository.count({
        where: { execution_status: ExecutionStatus.SUCCESS },
      }),
    ]);

    // Get total tasks created by intelligence
    const executionsWithTasks = await this.executionRepository.find({
      where: { execution_status: ExecutionStatus.SUCCESS },
      select: ['tasks_created'],
    });

    const tasksCreatedByIntelligence = executionsWithTasks.reduce(
      (total, exec) => {
        return (
          total +
          (Array.isArray(exec.tasks_created) ? exec.tasks_created.length : 0)
        );
      },
      0,
    );

    // Get most used workflows
    const mostUsedWorkflows = await this.workflowRepository.find({
      order: { usage_count: 'DESC' },
      take: 5,
      select: ['id', 'name', 'usage_count', 'category'],
    });

    // Get recent executions
    const recentExecutions = await this.executionRepository.find({
      order: { executed_at: 'DESC' },
      take: 10,
    });

    const recentExecutionsData = await Promise.all(
      recentExecutions.map(async (exec) => {
        const trigger = await this.triggerRepository.findOne({
          where: { id: exec.trigger_id },
        });
        return {
          id: exec.id,
          trigger_name: trigger?.name || 'Unknown',
          execution_status: exec.execution_status,
          tasks_created_count: Array.isArray(exec.tasks_created)
            ? exec.tasks_created.length
            : 0,
          executed_at: exec.executed_at,
        };
      }),
    );

    return {
      total_workflows: totalWorkflows,
      active_workflows: activeWorkflows,
      total_triggers: totalTriggers,
      active_triggers: activeTriggers,
      total_executions: totalExecutions,
      successful_executions: successfulExecutions,
      tasks_created_by_intelligence: tasksCreatedByIntelligence,
      most_used_workflows: mostUsedWorkflows.map((wf) => ({
        id: wf.id,
        name: wf.name,
        category: wf.category,
        usage_count: wf.usage_count,
      })),
      recent_executions: recentExecutionsData,
    };
  }

  /**
   * Detect duplicate tasks
   */
  async detectDuplicates(
    dto: DetectDuplicatesDto,
  ): Promise<DuplicateGroupDto[]> {
    this.logger.log(`Detecting duplicates for last ${dto.days_back} days`);

    const threshold = dto.threshold || 80;
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - dto.days_back);

    // Fetch recent tasks
    const tasks = await this.dataSource.query(
      `
      SELECT 
        id, name, description, category, subcategory, 
        priority, tags, link_id, task_parent
      FROM tasks
      WHERE created_at >= ?
      ORDER BY created_at DESC
      `,
      [cutoffDate],
    );

    // Group similar tasks
    const duplicateGroups: DuplicateGroupDto[] = [];
    const processed = new Set<number>();

    for (let i = 0; i < tasks.length; i++) {
      if (processed.has(tasks[i].id)) continue;

      const similarTasks = [tasks[i].id];
      processed.add(tasks[i].id);

      for (let j = i + 1; j < tasks.length; j++) {
        if (processed.has(tasks[j].id)) continue;

        const similarity = this.calculateSimilarity(tasks[i], tasks[j]);
        if (similarity >= threshold) {
          similarTasks.push(tasks[j].id);
          processed.add(tasks[j].id);
        }
      }

      if (similarTasks.length > 1) {
        duplicateGroups.push({
          task_ids: similarTasks,
          similarity_score: threshold,
          common_attributes: {
            category: tasks[i].category,
            subcategory: tasks[i].subcategory,
            task_parent: tasks[i].task_parent,
          },
        });

        // Store metric
        await this.metricRepository.save({
          metric_type: MetricType.DUPLICATE_DETECTION,
          metric_data: {
            task_ids: similarTasks,
            similarity_score: threshold,
          },
          task_ids: similarTasks,
          confidence_score: threshold,
        });
      }
    }

    return duplicateGroups;
  }

  /**
   * Calculate similarity between two tasks (simple algorithm)
   */
  private calculateSimilarity(task1: any, task2: any): number {
    let score = 0;
    let maxScore = 0;

    // Name similarity (40%)
    maxScore += 40;
    if (task1.name && task2.name) {
      const nameSimilarity = this.stringSimilarity(
        task1.name.toLowerCase(),
        task2.name.toLowerCase(),
      );
      score += nameSimilarity * 40;
    }

    // Category match (20%)
    maxScore += 20;
    if (task1.category === task2.category) {
      score += 20;
    }

    // Subcategory match (15%)
    maxScore += 15;
    if (task1.subcategory === task2.subcategory) {
      score += 15;
    }

    // Task parent match (15%)
    maxScore += 15;
    if (task1.task_parent === task2.task_parent) {
      score += 15;
    }

    // Link ID match (10%)
    maxScore += 10;
    if (task1.link_id === task2.link_id) {
      score += 10;
    }

    return (score / maxScore) * 100;
  }

  /**
   * Simple string similarity (Levenshtein-based)
   */
  private stringSimilarity(str1: string, str2: string): number {
    const longer = str1.length > str2.length ? str1 : str2;
    const shorter = str1.length > str2.length ? str2 : str1;

    if (longer.length === 0) return 1.0;

    const editDistance = this.levenshteinDistance(longer, shorter);
    return (longer.length - editDistance) / longer.length;
  }

  /**
   * Levenshtein distance calculation
   */
  private levenshteinDistance(str1: string, str2: string): number {
    const matrix = [];

    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }

    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1,
          );
        }
      }
    }

    return matrix[str2.length][str1.length];
  }

  /**
   * Identify patterns in tasks
   */
  async identifyPatterns(): Promise<any> {
    this.logger.log('Identifying task patterns');

    // Get task distribution by category
    const categoryPattern = await this.dataSource.query(`
      SELECT 
        category,
        COUNT(*) as task_count,
        AVG(TIMESTAMPDIFF(HOUR, created_at, updated_at)) as avg_completion_hours
      FROM tasks
      WHERE status = 'completed'
      GROUP BY category
      ORDER BY task_count DESC
    `);

    // Get hourly distribution
    const hourlyPattern = await this.dataSource.query(`
      SELECT 
        HOUR(created_at) as hour_of_day,
        COUNT(*) as task_count
      FROM tasks
      WHERE created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
      GROUP BY hour_of_day
      ORDER BY hour_of_day
    `);

    // Store pattern metric
    await this.metricRepository.save({
      metric_type: MetricType.PATTERN_ANALYSIS,
      metric_data: {
        category_pattern: categoryPattern,
        hourly_pattern: hourlyPattern,
        analyzed_at: new Date(),
      },
      confidence_score: 95,
    });

    return {
      category_patterns: categoryPattern,
      hourly_patterns: hourlyPattern,
    };
  }
}
