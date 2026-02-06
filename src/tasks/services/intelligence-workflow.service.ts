import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IntelligenceWorkflow } from '../entities/intelligence-workflow.entity';
import { IntelligenceWorkflowStep } from '../entities/intelligence-workflow-step.entity';
import {
  CreateWorkflowDto,
  UpdateWorkflowDto,
  WorkflowResponseDto,
} from '../dto/intelligence-center.dto';

@Injectable()
export class IntelligenceWorkflowService {
  constructor(
    @InjectRepository(IntelligenceWorkflow)
    private readonly workflowRepository: Repository<IntelligenceWorkflow>,
    @InjectRepository(IntelligenceWorkflowStep)
    private readonly stepRepository: Repository<IntelligenceWorkflowStep>,
  ) {}

  /**
   * Get all workflows
   */
  async findAll(): Promise<WorkflowResponseDto[]> {
    const workflows = await this.workflowRepository.find({
      order: { created_at: 'DESC' },
    });

    return Promise.all(workflows.map((wf) => this.mapToDto(wf)));
  }

  /**
   * Get workflow by ID
   */
  async findOne(id: number): Promise<WorkflowResponseDto> {
    const workflow = await this.workflowRepository.findOne({
      where: { id },
    });

    if (!workflow) {
      throw new NotFoundException(`Workflow with ID ${id} not found`);
    }

    return this.mapToDto(workflow);
  }

  /**
   * Create new workflow
   */
  async create(
    dto: CreateWorkflowDto,
    userId: string,
  ): Promise<WorkflowResponseDto> {
    // Create workflow
    const workflow = this.workflowRepository.create({
      name: dto.name,
      description: dto.description,
      category: dto.category,
      icon: dto.icon,
      created_by: userId,
    });

    const savedWorkflow = await this.workflowRepository.save(workflow);

    // Create steps
    if (dto.steps && dto.steps.length > 0) {
      const steps = dto.steps.map((stepDto) =>
        this.stepRepository.create({
          ...stepDto,
          workflow_id: savedWorkflow.id,
        }),
      );
      await this.stepRepository.save(steps);
    }

    return this.findOne(savedWorkflow.id);
  }

  /**
   * Update workflow
   */
  async update(
    id: number,
    dto: UpdateWorkflowDto,
  ): Promise<WorkflowResponseDto> {
    const workflow = await this.workflowRepository.findOne({ where: { id } });
    if (!workflow) {
      throw new NotFoundException(`Workflow with ID ${id} not found`);
    }

    // Update workflow fields
    if (dto.name !== undefined) workflow.name = dto.name;
    if (dto.description !== undefined) workflow.description = dto.description;
    if (dto.category !== undefined) workflow.category = dto.category;
    if (dto.icon !== undefined) workflow.icon = dto.icon;
    if (dto.is_active !== undefined) workflow.is_active = dto.is_active;

    await this.workflowRepository.save(workflow);

    // Update steps if provided
    if (dto.steps) {
      // Delete existing steps
      await this.stepRepository.delete({ workflow_id: id });

      // Create new steps
      const steps = dto.steps.map((stepDto) =>
        this.stepRepository.create({
          ...stepDto,
          workflow_id: id,
        }),
      );
      await this.stepRepository.save(steps);
    }

    return this.findOne(id);
  }

  /**
   * Delete workflow
   */
  async delete(id: number): Promise<void> {
    const workflow = await this.workflowRepository.findOne({ where: { id } });
    if (!workflow) {
      throw new NotFoundException(`Workflow with ID ${id} not found`);
    }

    await this.workflowRepository.remove(workflow);
  }

  /**
   * Toggle workflow active status
   */
  async toggle(id: number): Promise<WorkflowResponseDto> {
    const workflow = await this.workflowRepository.findOne({ where: { id } });
    if (!workflow) {
      throw new NotFoundException(`Workflow with ID ${id} not found`);
    }

    workflow.is_active = !workflow.is_active;
    await this.workflowRepository.save(workflow);

    return this.findOne(id);
  }

  /**
   * Increment usage count
   */
  async incrementUsageCount(id: number): Promise<void> {
    await this.workflowRepository.increment({ id }, 'usage_count', 1);
  }

  /**
   * Map entity to DTO
   */
  private async mapToDto(
    workflow: IntelligenceWorkflow,
  ): Promise<WorkflowResponseDto> {
    // Manually fetch steps
    const steps = await this.stepRepository.find({
      where: { workflow_id: workflow.id },
      order: { step_order: 'ASC' },
    });

    return {
      id: workflow.id,
      name: workflow.name,
      description: workflow.description,
      category: workflow.category,
      icon: workflow.icon,
      is_active: workflow.is_active,
      usage_count: workflow.usage_count,
      created_by: workflow.created_by,
      created_at: workflow.created_at,
      updated_at: workflow.updated_at,
      steps: steps.map((step) => ({
        task_name: step.task_name,
        task_description: step.task_description,
        category: step.category,
        subcategory: step.subcategory,
        priority: step.priority,
        estimated_duration: step.estimated_duration,
        tags: step.tags,
        step_order: step.step_order,
      })),
    };
  }
}
