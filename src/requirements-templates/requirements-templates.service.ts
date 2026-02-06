import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import {
  RequirementsTemplate,
  RequirementSection,
  RequirementItem,
  RequirementItemType,
  TaskRequirements,
  RequirementFulfillment,
} from './entities';
import {
  CreateRequirementsTemplateDto,
  UpdateRequirementsTemplateDto,
  AttachRequirementsTemplateDto,
  UpdateRequirementFulfillmentDto,
  RequirementsTemplatesQueryDto,
} from './dto';

@Injectable()
export class RequirementsTemplatesService {
  constructor(
    @InjectRepository(RequirementsTemplate)
    private requirementsTemplateRepository: Repository<RequirementsTemplate>,
    @InjectRepository(RequirementSection)
    private requirementSectionRepository: Repository<RequirementSection>,
    @InjectRepository(RequirementItem)
    private requirementItemRepository: Repository<RequirementItem>,
    @InjectRepository(TaskRequirements)
    private taskRequirementsRepository: Repository<TaskRequirements>,
    @InjectRepository(RequirementFulfillment)
    private requirementFulfillmentRepository: Repository<RequirementFulfillment>,
  ) {}

  // Requirements Templates Management

  async findAllTemplates(query: RequirementsTemplatesQueryDto) {
    const { category, is_active, search, page = 1, limit = 10 } = query;
    const queryBuilder = this.requirementsTemplateRepository
      .createQueryBuilder('template')
      .leftJoinAndSelect('template.sections', 'section')
      .leftJoinAndSelect('section.items', 'item')
      .orderBy('template.created_at', 'DESC')
      .addOrderBy('section.order_index', 'ASC')
      .addOrderBy('item.order_index', 'ASC');

    if (category) {
      queryBuilder.andWhere('template.category = :category', { category });
    }

    if (is_active !== undefined) {
      queryBuilder.andWhere('template.is_active = :is_active', {
        is_active: is_active ? 1 : 0,
      });
    }

    if (search) {
      queryBuilder.andWhere(
        '(template.name LIKE :search OR template.description LIKE :search)',
        { search: `%${search}%` },
      );
    }
    const [templates, total] = await queryBuilder
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return {
      templates,
      total,
      page,
      limit,
      total_pages: Math.ceil(total / limit),
    };
  }

  async findOneTemplate(id: number): Promise<RequirementsTemplate> {
    const template = await this.requirementsTemplateRepository.findOne({
      where: { id },
      relations: ['sections', 'sections.items'],
      order: {
        sections: {
          order_index: 'ASC',
          items: {
            order_index: 'ASC',
          },
        },
      },
    });

    if (!template) {
      throw new NotFoundException('Requirements template not found');
    }

    return template;
  }

  async createTemplate(
    createDto: CreateRequirementsTemplateDto,
    userId?: number,
  ): Promise<RequirementsTemplate> {
    const template = this.requirementsTemplateRepository.create({
      name: createDto.name,
      description: createDto.description,
      category: createDto.category,
      subcategory: createDto.subcategory,
      is_active: createDto.is_active ?? true,
      created_by: userId,
      updated_by: userId,
    });

    // Process sections and items
    if (createDto.sections) {
      template.sections = createDto.sections.map((sectionDto, sectionIndex) => {
        const section = this.requirementSectionRepository.create({
          name: sectionDto.name,
          description: sectionDto.description,
          order_index: sectionDto.order_index ?? sectionIndex,
        });

        if (sectionDto.items) {
          section.items = sectionDto.items.map((itemDto, itemIndex) => {
            return this.requirementItemRepository.create({
              type: itemDto.type,
              label: itemDto.label,
              description: itemDto.description,
              required: itemDto.required ?? false,
              order_index: itemDto.order_index ?? itemIndex,
              placeholder: itemDto.placeholder,
              min_value: itemDto.min_value,
              max_value: itemDto.max_value,
              options: itemDto.options,
            });
          });
        }

        return section;
      });
    }

    return await this.requirementsTemplateRepository.save(template);
  }

  async updateTemplate(
    id: number,
    updateDto: UpdateRequirementsTemplateDto,
    userId?: number,
  ): Promise<RequirementsTemplate> {
    const template = await this.findOneTemplate(id);

    // Update basic template fields
    if (updateDto.name !== undefined) template.name = updateDto.name;
    if (updateDto.description !== undefined)
      template.description = updateDto.description;
    if (updateDto.category !== undefined)
      template.category = updateDto.category;
    if (updateDto.subcategory !== undefined)
      template.subcategory = updateDto.subcategory;
    if (updateDto.is_active !== undefined)
      template.is_active = updateDto.is_active;
    template.updated_by = userId;

    // If sections are provided, intelligently merge/update them
    if (updateDto.sections) {
      // Collect IDs from payload to determine what to keep
      const payloadSectionIds = updateDto.sections
        .map((s: any) => s.id)
        .filter((id) => typeof id === 'number');

      const payloadItemIds: number[] = [];
      updateDto.sections.forEach((s: any) => {
        if (s.items) {
          s.items.forEach((item: any) => {
            if (typeof item.id === 'number') {
              payloadItemIds.push(item.id);
            }
          });
        }
      });

      // Collect items to delete (items not in payload)
      const allItemIds = template.sections.flatMap((s) =>
        s.items.map((i) => i.id),
      );
      const itemsToDelete = allItemIds.filter(
        (id) => !payloadItemIds.includes(id),
      );

      // Delete fulfillments for items that will be deleted
      if (itemsToDelete.length > 0) {
        await this.requirementFulfillmentRepository.delete({
          requirement_item_id: In(itemsToDelete),
        });
      }

      // Delete sections that are not in the payload (this will cascade to items)
      const sectionsToDelete = template.sections
        .filter((s) => !payloadSectionIds.includes(s.id))
        .map((s) => s.id);

      if (sectionsToDelete.length > 0) {
        // Get all items from sections that will be deleted
        const itemsFromDeletedSections = template.sections
          .filter((s) => sectionsToDelete.includes(s.id))
          .flatMap((s) => s.items.map((i) => i.id));

        // Delete fulfillments for these items too
        if (itemsFromDeletedSections.length > 0) {
          await this.requirementFulfillmentRepository.delete({
            requirement_item_id: In(itemsFromDeletedSections),
          });
        }

        await this.requirementSectionRepository.delete(sectionsToDelete);
      }

      // Delete items that are not in the payload (items from sections that still exist)
      const standaloneItemsToDelete = itemsToDelete.filter((itemId) => {
        const section = template.sections.find((s) =>
          s.items.some((i) => i.id === itemId),
        );
        return section && !sectionsToDelete.includes(section.id);
      });

      if (standaloneItemsToDelete.length > 0) {
        await this.requirementItemRepository.delete(standaloneItemsToDelete);
      }

      // Process each section from payload
      const updatedSections = [];
      for (
        let sectionIndex = 0;
        sectionIndex < updateDto.sections.length;
        sectionIndex++
      ) {
        const sectionDto: any = updateDto.sections[sectionIndex];
        let section;

        if (typeof sectionDto.id === 'number') {
          // Update existing section
          const existingSection = template.sections.find(
            (s) => s.id === sectionDto.id,
          );
          if (existingSection) {
            existingSection.name = sectionDto.name;
            existingSection.description = sectionDto.description;
            existingSection.order_index =
              sectionDto.order_index ?? sectionIndex;
            section = existingSection;
          }
        } else {
          // Create new section (string ID from frontend)
          section = this.requirementSectionRepository.create({
            name: sectionDto.name,
            description: sectionDto.description,
            requirements_template_id: id,
            order_index: sectionDto.order_index ?? sectionIndex,
          });
        }

        // Process items for this section
        if (section && sectionDto.items) {
          const updatedItems = [];
          for (
            let itemIndex = 0;
            itemIndex < sectionDto.items.length;
            itemIndex++
          ) {
            const itemDto: any = sectionDto.items[itemIndex];
            let item;

            if (typeof itemDto.id === 'number') {
              // Update existing item
              const existingItem = section.items?.find(
                (i) => i.id === itemDto.id,
              );
              if (existingItem) {
                existingItem.type = itemDto.type;
                existingItem.label = itemDto.label;
                existingItem.description = itemDto.description;
                existingItem.required = itemDto.required ?? false;
                existingItem.order_index =
                  itemDto.order_index ?? itemDto.order ?? itemIndex;
                existingItem.placeholder = itemDto.placeholder;
                existingItem.min_value = itemDto.min_value;
                existingItem.max_value = itemDto.max_value;
                existingItem.options = itemDto.options;
                item = existingItem;
              }
            } else {
              // Create new item (string ID from frontend)
              item = this.requirementItemRepository.create({
                type: itemDto.type,
                label: itemDto.label,
                description: itemDto.description,
                required: itemDto.required ?? false,
                order_index: itemDto.order_index ?? itemDto.order ?? itemIndex,
                placeholder: itemDto.placeholder,
                min_value: itemDto.min_value,
                max_value: itemDto.max_value,
                options: itemDto.options,
              });
              // Set section relationship (TypeORM will handle the ID)
              if (typeof sectionDto.id === 'number') {
                item.section_id = section.id;
              }
            }

            if (item) {
              updatedItems.push(item);
            }
          }
          section.items = updatedItems;
        }

        if (section) {
          updatedSections.push(section);
        }
      }

      template.sections = updatedSections;
    }

    return await this.requirementsTemplateRepository.save(template);
  }

  async deleteTemplate(id: number): Promise<void> {
    const template = await this.findOneTemplate(id);

    // Check if template is being used by any tasks
    const usageCount = await this.taskRequirementsRepository.count({
      where: { requirements_template_id: id },
    });

    if (usageCount > 0) {
      throw new ConflictException(
        `Cannot delete template. It is currently being used by ${usageCount} task(s).`,
      );
    }

    await this.requirementsTemplateRepository.remove(template);
  }

  // Task Requirements Management

  async attachTemplateToTask(
    taskId: number,
    attachDto: AttachRequirementsTemplateDto,
  ): Promise<TaskRequirements> {
    // Check if task already has requirements
    const existingRequirements = await this.taskRequirementsRepository.findOne({
      where: { task_id: taskId },
    });

    if (existingRequirements) {
      throw new ConflictException(
        'Task already has a requirements template attached',
      );
    }

    // Verify template exists
    const template = await this.findOneTemplate(
      attachDto.requirements_template_id,
    );

    // Create task requirements
    const taskRequirements = this.taskRequirementsRepository.create({
      task_id: taskId,
      requirements_template_id: attachDto.requirements_template_id,
    });

    const savedTaskRequirements =
      await this.taskRequirementsRepository.save(taskRequirements);

    // Create fulfillment records for all requirement items
    const fulfillments: RequirementFulfillment[] = [];
    for (const section of template.sections) {
      for (const item of section.items) {
        const fulfillment = this.requirementFulfillmentRepository.create({
          task_requirements_id: savedTaskRequirements.id,
          requirement_item_id: item.id,
        });
        fulfillments.push(fulfillment);
      }
    }

    await this.requirementFulfillmentRepository.save(fulfillments);

    // Increment template usage count
    await this.requirementsTemplateRepository.increment(
      { id: attachDto.requirements_template_id },
      'usage_count',
      1,
    );

    // Return with relations
    return await this.taskRequirementsRepository.findOne({
      where: { id: savedTaskRequirements.id },
      relations: [
        'template',
        'template.sections',
        'template.sections.items',
        'fulfillments',
      ],
    });
  }

  async getTaskRequirements(taskId: number): Promise<TaskRequirements> {
    const taskRequirements = await this.taskRequirementsRepository
      .createQueryBuilder('taskReqs')
      .select([
        'taskReqs.id',
        'taskReqs.task_id',
        'taskReqs.requirements_template_id',
        'taskReqs.all_completed',
        'taskReqs.completion_percentage',
        'taskReqs.created_at',
        'taskReqs.updated_at',
        'template.id',
        'template.name',
        'template.description',
        'template.category',
        'template.subcategory',
        'template.is_active',
        'template.usage_count',
        'template.created_by',
        'template.updated_by',
        'template.created_at',
        'template.updated_at',
        'sections.id',
        'sections.requirements_template_id',
        'sections.name',
        'sections.description',
        'sections.order_index',
        'sections.created_at',
        'sections.updated_at',
        'items.id',
        'items.section_id',
        'items.type',
        'items.label',
        'items.description',
        'items.required',
        'items.order_index',
        'items.placeholder',
        'items.min_value',
        'items.max_value',
        'items.options',
        'items.created_at',
        'items.updated_at',
        'fulfillments.id',
        'fulfillments.task_requirements_id',
        'fulfillments.requirement_item_id',
        'fulfillments.value',
        'fulfillments.attachment_urls', // Explicitly select attachment_urls
        'fulfillments.completed',
        'fulfillments.completed_at',
        'fulfillments.completed_by',
        'fulfillments.created_at',
        'fulfillments.updated_at',
        'requirement_item.id',
        'requirement_item.section_id',
        'requirement_item.type',
        'requirement_item.label',
        'requirement_item.description',
        'requirement_item.required',
        'requirement_item.order_index',
        'requirement_item.placeholder',
        'requirement_item.min_value',
        'requirement_item.max_value',
        'requirement_item.options',
        'requirement_item.created_at',
        'requirement_item.updated_at',
      ])
      .leftJoin('taskReqs.template', 'template')
      .leftJoin('template.sections', 'sections')
      .leftJoin('sections.items', 'items')
      .leftJoin('taskReqs.fulfillments', 'fulfillments')
      .leftJoin('fulfillments.requirement_item', 'requirement_item')
      .where('taskReqs.task_id = :taskId', { taskId })
      .orderBy('sections.order_index', 'ASC')
      .addOrderBy('items.order_index', 'ASC')
      .getOne();

    if (!taskRequirements) {
      return null;
    }

    return taskRequirements;
  }

  async updateRequirementFulfillment(
    taskId: number,
    requirementItemId: number,
    updateDto: UpdateRequirementFulfillmentDto,
    userId?: string,
  ): Promise<RequirementFulfillment> {
    const taskRequirements = await this.getTaskRequirements(taskId);

    const fulfillment = await this.requirementFulfillmentRepository.findOne({
      where: {
        task_requirements_id: taskRequirements.id,
        requirement_item_id: requirementItemId,
      },
      relations: ['requirement_item'],
    });

    if (!fulfillment) {
      throw new NotFoundException('Requirement fulfillment not found');
    }

    // Validate the value based on requirement type
    this.validateRequirementValue(
      fulfillment.requirement_item,
      updateDto.value,
    );

    // Update fulfillment
    const isCompleted = this.isRequirementCompleted(
      fulfillment.requirement_item,
      updateDto.value,
      updateDto.attachment_urls,
    );

    // Clean up empty values to prevent JSON parsing errors
    const cleanValue =
      updateDto.value === '' || updateDto.value === undefined
        ? null
        : updateDto.value;
    const cleanAttachmentUrls =
      updateDto.attachment_urls && updateDto.attachment_urls.length > 0
        ? updateDto.attachment_urls
        : null;

    Object.assign(fulfillment, {
      value: cleanValue,
      attachment_urls: cleanAttachmentUrls,
      completed: isCompleted,
      completed_at: isCompleted ? new Date() : null,
      completed_by: isCompleted ? userId : null,
    });

    const savedFulfillment =
      await this.requirementFulfillmentRepository.save(fulfillment);

    // Update task requirements completion status
    await this.updateTaskRequirementsCompletion(taskRequirements.id);

    return savedFulfillment;
  }

  async detachTemplateFromTask(taskId: number): Promise<void> {
    const taskRequirements = await this.taskRequirementsRepository.findOne({
      where: { task_id: taskId },
    });

    if (!taskRequirements) {
      return null;
    }

    // Decrement template usage count
    await this.requirementsTemplateRepository.decrement(
      { id: taskRequirements.requirements_template_id },
      'usage_count',
      1,
    );

    // Delete task requirements (cascade will handle fulfillments)
    await this.taskRequirementsRepository.remove(taskRequirements);
  }

  // Helper Methods

  private validateRequirementValue(item: RequirementItem, value: any): void {
    // Note: We don't block updates for required fields that are incomplete
    // We just track completion status and let users update values
    // This allows users to remove/replace photos and other values

    switch (item.type) {
      case RequirementItemType.CHECKLIST:
      case RequirementItemType.YES_NO:
        if (
          value !== undefined &&
          value !== null &&
          typeof value !== 'boolean'
        ) {
          throw new BadRequestException(
            `Field "${item.label}" must be a boolean value`,
          );
        }
        break;

      case RequirementItemType.COUNT:
      case RequirementItemType.RATING:
        if (value !== undefined && value !== null) {
          if (typeof value !== 'number') {
            throw new BadRequestException(
              `Field "${item.label}" must be a number`,
            );
          }
          // if (item.min_value !== null && value < item.min_value) {
          //   throw new BadRequestException(
          //     `Field "${item.label}" must be at least ${item.min_value}`,
          //   );
          // }
          // if (item.max_value !== null && value > item.max_value) {
          //   throw new BadRequestException(
          //     `Field "${item.label}" must be at most ${item.max_value}`,
          //   );
          // }
        }
        break;

      case RequirementItemType.TEXT:
        if (
          value !== undefined &&
          value !== null &&
          typeof value !== 'string'
        ) {
          throw new BadRequestException(
            `Field "${item.label}" must be a string`,
          );
        }
        break;

      case RequirementItemType.PHOTO:
        // No validation error for photos - allow users to add/remove freely
        // Completion status will be tracked based on whether attachments exist
        break;
    }
  }

  private isRequirementCompleted(
    item: RequirementItem,
    value: any,
    attachmentUrls?: string[],
  ): boolean {
    switch (item.type) {
      case RequirementItemType.CHECKLIST:
      case RequirementItemType.YES_NO:
        return value === true;

      case RequirementItemType.COUNT:
      case RequirementItemType.RATING:
        return (
          typeof value === 'number' &&
          value >= item.min_value &&
          value <= item.max_value
        );

      case RequirementItemType.TEXT:
        return typeof value === 'string' && value.trim().length > 0;

      case RequirementItemType.PHOTO:
        return attachmentUrls && attachmentUrls.length > 0;

      default:
        return false;
    }
  }

  private async updateTaskRequirementsCompletion(
    taskRequirementsId: number,
  ): Promise<void> {
    const taskRequirements = await this.taskRequirementsRepository.findOne({
      where: { id: taskRequirementsId },
      relations: ['fulfillments', 'fulfillments.requirement_item'],
    });

    if (!taskRequirements) {
      return;
    }

    const requiredFulfillments = taskRequirements.fulfillments.filter(
      (f) => f.requirement_item.required,
    );
    const completedRequiredFulfillments = requiredFulfillments.filter(
      (f) => f.completed,
    );

    const totalFulfillments = taskRequirements.fulfillments.length;
    const completedFulfillments = taskRequirements.fulfillments.filter(
      (f) => f.completed,
    ).length;

    const allCompleted =
      requiredFulfillments.length > 0 &&
      completedRequiredFulfillments.length === requiredFulfillments.length;

    const completionPercentage =
      totalFulfillments > 0
        ? (completedFulfillments / totalFulfillments) * 100
        : 0;

    await this.taskRequirementsRepository.update(taskRequirementsId, {
      all_completed: allCompleted,
      completion_percentage: Math.round(completionPercentage * 100) / 100,
    });
  }

  // Utility method to check if task can be completed
  async canTaskBeCompleted(taskId: number): Promise<boolean> {
    try {
      const taskRequirements = await this.getTaskRequirements(taskId);

      // If no requirements found, task can be completed
      if (!taskRequirements) {
        return true;
      }

      return taskRequirements.all_completed;
    } catch (error) {
      // If no requirements found, task can be completed
      if (error instanceof NotFoundException) {
        return true;
      }
      throw error;
    }
  }
}
