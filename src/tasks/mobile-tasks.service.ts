import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import * as mongoose from 'mongoose';
import {
  MobileTasksQueryDto,
  MobileTaskDto,
  BulkUpdateStatusDto,
  BulkDeleteTasksDto,
  MobilePropertyDto,
  MobileCategoryDto,
  MobileSubcategoryDto,
} from './dto/mobile-tasks.dto';
import { CheckoutCleaningCompletionService } from './services/checkout-cleaning-completion.service';

@Injectable()
export class MobileTasksService {
  private readonly logger = new Logger(MobileTasksService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    @InjectConnection('listings') private mongoConnection: Connection,
    private readonly checkoutCleaningCompletionService: CheckoutCleaningCompletionService,
  ) {}

  /**
   * Get tasks for mobile app with filters
   * Automatically filters by assigned user from JWT
   * Follows the same pattern as TasksService.findTasks()
   */
  async getMobileTasks(
    userId: string,
    query: MobileTasksQueryDto,
  ): Promise<MobileTaskDto[]> {
    const whereClauses: string[] = [];
    const params: any[] = [];

    // Always filter by assigned user
    whereClauses.push('tasks.assigned_user_id = ?');
    params.push(userId);

    // Fetch user's city restrictions
    let userCities: string[] = [];
    try {
      const usersCollection = this.mongoConnection.collection('users');
      const objectId = new mongoose.Types.ObjectId(userId);
      const user = await usersCollection
        .findOne({ _id: objectId })
        .then((doc) => doc);

      if (
        user &&
        user.cities &&
        Array.isArray(user.cities) &&
        user.cities.length > 0
      ) {
        userCities = user.cities;
        console.log(
          `Filtering tasks for user cities: ${userCities.join(', ')}`,
        );
      }
    } catch (error) {
      this.logger.warn(`Failed to fetch user cities: ${error.message}`);
    }

    // Search filter (search in name, description, link_id, subcategory like main tasks service)
    if (query.search) {
      whereClauses.push(
        '(tasks.name LIKE ? OR tasks.description LIKE ? OR tasks.link_id LIKE ? OR tasks.subcategory LIKE ?)',
      );
      params.push(
        `%${query.search}%`,
        `%${query.search}%`,
        `%${query.search}%`,
        `%${query.search}%`,
      );
    }
    console.log(query.propertyId, 'query.propertyId');
    console.log(query.multiunitId, 'query.multiunitId');

    // Property filter - use smart location filter like main tasks service
    if (query.propertyId && query.propertyId !== 'all') {
      const multiunitConditions = [
        '(tasks.task_parent = ? AND tasks.link_id = ?)', // Direct multiunit tasks
        '(tasks.task_parent = ? AND tasks.link_id IN (SELECT reservation_id FROM reservations WHERE multiunit_id = ?))', // Reservation tasks
        '(tasks.task_parent = ? AND tasks.link_id IN (SELECT internal_name FROM apartment_attributes WHERE multiunit_id = ?))', // Internal name tasks
        '(tasks.task_parent IS NULL OR tasks.task_parent = ? AND tasks.link_id = ?)', // Null tasks
      ];
      whereClauses.push(`(${multiunitConditions.join(' OR ')})`);
      params.push(
        'multiunit',
        query.propertyId,
        'reservation',
        query.propertyId,
        'internal_name',
        query.propertyId,
        '',
        query.propertyId,
      );
    }

    // Multiunit filter - filter all tasks within a specific multiunit
    if (query.multiunitId && query.multiunitId !== 'all') {
      const multiunitConditions = [
        '(tasks.task_parent = ? AND tasks.link_id = ?)', // Direct multiunit tasks
        '(tasks.task_parent = ? AND tasks.link_id IN (SELECT reservation_id FROM reservations WHERE multiunit_id = ?))', // Reservation tasks for this multiunit
        '(tasks.task_parent = ? AND tasks.link_id IN (SELECT internal_name FROM apartment_attributes WHERE multiunit_id = ?))', // Internal name tasks for this multiunit
      ];
      whereClauses.push(`(${multiunitConditions.join(' OR ')})`);
      params.push(
        'multiunit',
        query.multiunitId,
        'reservation',
        query.multiunitId,
        'internal_name',
        query.multiunitId,
      );
    }

    // City filter - only apply if no specific property/multiunit is selected
    // (property/multiunit dropdowns are already filtered by user's city access)
    if (
      userCities.length > 0 &&
      (!query.propertyId || query.propertyId === 'all') &&
      (!query.multiunitId || query.multiunitId === 'all')
    ) {
      // Add city filter using subquery to get multiunit_id from link_id
      const cityPlaceholders = userCities.map(() => '?').join(',');
      whereClauses.push(`
        (
          (tasks.task_parent = 'multiunit' AND tasks.link_id IN (
            SELECT multiunit_id FROM multiunit_attributes WHERE city IN (${cityPlaceholders})
          ))
          OR
          (tasks.task_parent = 'reservation' AND tasks.link_id IN (
            SELECT reservation_id FROM reservations r 
            INNER JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id 
            WHERE ma.city IN (${cityPlaceholders})
          ))
          OR
          (tasks.task_parent = 'internal_name' AND tasks.link_id IN (
            SELECT aa.internal_name FROM apartment_attributes aa
            INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
            WHERE ma.city IN (${cityPlaceholders})
          ))
        )
      `);
      // Add cities for each subquery
      params.push(...userCities, ...userCities, ...userCities);
    }

    console.log(whereClauses, 'whereClauses');
    console.log(params, 'params');
    // Status filter - map mobile status to internal status
    if (query.status) {
      const internalStatus = this.mapMobileStatusToInternal(query.status);
      if (internalStatus === 'todo') {
        // Handle todo/pending equivalence like main tasks service
        whereClauses.push('(tasks.status = ? OR tasks.status = ?)');
        params.push('todo', 'pending');
      } else {
        whereClauses.push('tasks.status = ?');
        params.push(internalStatus);
      }
    }

    // Priority filter
    if (query.priority) {
      whereClauses.push('tasks.priority = ?');
      params.push(query.priority);
    }

    // Category filter
    if (query.category) {
      whereClauses.push('tasks.category = ?');
      params.push(query.category);
    }

    // Subcategory filter
    if (query.subcategory) {
      whereClauses.push('tasks.subcategory = ?');
      params.push(query.subcategory);
    }

    // Date filter
    if (query.dateFilter) {
      const dateCondition = this.buildDateFilter(query.dateFilter);
      whereClauses.push(dateCondition);
    }

    // Exclude done/completed tasks by default (mobile app behavior)
    if (!query.status) {
      whereClauses.push('tasks.status NOT IN (?, ?)');
      params.push('done', 'completed');
    }

    // Add filter for hide_if_not_active tasks - optimized with LEFT JOIN
    // Hide task if: hide_if_not_active=1 AND task_parent='reservation' AND (reservation doesn't exist OR reservation_status != 'active')
    whereClauses.push(
      `(
        tasks.hide_if_not_active = 0 
        OR tasks.task_parent != 'reservation'
        OR reservations.reservation_id IS NOT NULL
      )`,
    );

    // Build query - optimized with LEFT JOIN to avoid correlated subquery
    const whereClause =
      whereClauses.length > 0 ? 'WHERE ' + whereClauses.join(' AND ') : '';

    const tasksQuery = `
      SELECT tasks.*
      FROM tasks
      LEFT JOIN reservations 
        ON tasks.task_parent = 'reservation' 
        AND reservations.reservation_id = tasks.link_id 
        AND reservations.reservation_status = 'active'
      ${whereClause}
      ORDER BY 
        CASE 
          WHEN tasks.priority = 'urgent' THEN 1
          WHEN tasks.priority = 'high' THEN 2
          WHEN tasks.priority = 'medium' THEN 3
          WHEN tasks.priority = 'low' THEN 4
          ELSE 5
        END,
        tasks.due_date ASC,
        tasks.created_at DESC
      LIMIT 500
    `;

    const tasks = await this.dataSource.query(tasksQuery, params);

    // Now fetch property names and user info in batch
    const tasksWithProperties = await this.enrichTasksWithPropertyInfo(tasks);
    const tasksWithUsers =
      await this.enrichTasksWithUserInfo(tasksWithProperties);

    return tasksWithUsers.map((task) => this.mapToMobileTask(task));
  }

  /**
   * Enrich tasks with property information
   * Fetches property names in batch for better performance
   */
  private async enrichTasksWithPropertyInfo(tasks: any[]): Promise<any[]> {
    if (tasks.length === 0) return tasks;

    // Group tasks by parent type
    const multiunitIds = new Set<string>();
    const internalNames = new Set<string>();
    const reservationIds = new Set<string>();

    for (const task of tasks) {
      if (task.task_parent === 'multiunit') {
        multiunitIds.add(task.link_id);
      } else if (task.task_parent === 'internal_name') {
        internalNames.add(task.link_id);
      } else if (task.task_parent === 'reservation') {
        reservationIds.add(task.link_id);
      }
    }

    // Fetch property info in batch
    const propertyMap = new Map<string, { name: string; code: string }>();

    // Fetch multiunit properties
    if (multiunitIds.size > 0) {
      const placeholders = Array.from(multiunitIds)
        .map(() => '?')
        .join(',');
      const multiunitProperties = await this.dataSource.query(
        `SELECT multiunit_id, listing_name FROM multiunit_attributes WHERE multiunit_id IN (${placeholders})`,
        Array.from(multiunitIds),
      );
      for (const prop of multiunitProperties) {
        propertyMap.set(prop.multiunit_id, {
          name: prop.multiunit_name || prop.multiunit_id,
          code: prop.multiunit_id,
        });
      }
    }

    // Fetch internal_name properties
    if (internalNames.size > 0) {
      const placeholders = Array.from(internalNames)
        .map(() => '?')
        .join(',');
      const internalProperties = await this.dataSource.query(
        `SELECT aa.internal_name, COALESCE(ma.listing_name, aa.internal_name) as name, COALESCE(ma.multiunit_id, aa.multiunit_id) as code
         FROM apartment_attributes aa
         LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
         WHERE aa.internal_name IN (${placeholders})`,
        Array.from(internalNames),
      );
      for (const prop of internalProperties) {
        propertyMap.set(prop.internal_name, {
          name: prop.name || prop.internal_name,
          code: prop.code || prop.internal_name,
        });
      }
    }

    // Fetch reservation properties
    if (reservationIds.size > 0) {
      const placeholders = Array.from(reservationIds)
        .map(() => '?')
        .join(',');
      const reservationProperties = await this.dataSource.query(
        `SELECT r.reservation_id, COALESCE(ma.listing_name, r.multiunit_id) as name, r.multiunit_id as code
         FROM reservations r
         LEFT JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id
         WHERE r.reservation_id IN (${placeholders})`,
        Array.from(reservationIds),
      );
      for (const prop of reservationProperties) {
        propertyMap.set(prop.reservation_id, {
          name: prop.name || prop.code || 'Unknown',
          code: prop.code || 'unknown',
        });
      }
    }

    // Enrich tasks with property info
    for (const task of tasks) {
      const propertyInfo = propertyMap.get(task.link_id);
      if (propertyInfo) {
        task.propertyName = propertyInfo.name;
        task.propertyCode = propertyInfo.code;
      } else {
        task.propertyName = task.link_id || 'Unknown Property';
        task.propertyCode = task.link_id || 'unknown';
      }
    }

    return tasks;
  }

  /**
   * Enrich tasks with user information from MongoDB
   * Fetches user emails in batch for better performance
   */
  private async enrichTasksWithUserInfo(tasks: any[]): Promise<any[]> {
    if (tasks.length === 0) return tasks;

    // Collect unique user IDs
    const userIds = new Set<string>();
    for (const task of tasks) {
      if (task.assigned_user_id) {
        userIds.add(task.assigned_user_id);
      }
    }

    if (userIds.size === 0) return tasks;

    try {
      // Fetch users from MongoDB - convert string IDs to ObjectId
      const usersCollection = this.mongoConnection.collection('users');
      const objectIds = Array.from(userIds)
        .map((id) => {
          try {
            return new mongoose.Types.ObjectId(id);
          } catch {
            return null;
          }
        })
        .filter((id) => id !== null);

      const users = await usersCollection
        .find({
          _id: { $in: objectIds },
        })
        .project({ _id: 1, email: 1, username: 1 })
        .toArray();

      // Create user map
      const userMap = new Map<string, { email: string; username: string }>();
      for (const user of users) {
        userMap.set(user._id.toString(), {
          email: user.email || '',
          username: user.username || user.email || 'User',
        });
      }

      // Enrich tasks with user info
      for (const task of tasks) {
        if (task.assigned_user_id) {
          const userInfo = userMap.get(task.assigned_user_id);
          if (userInfo) {
            task.assigneeEmail = userInfo.email;
            task.assigneeName = userInfo.username;
          }
        }
      }
    } catch (error) {
      this.logger.warn(
        `Failed to fetch user info from MongoDB: ${error.message}`,
      );
      // Continue without user info if MongoDB fetch fails
    }

    return tasks;
  }

  /**
   * Get properties and multiunits for dropdown
   *
   * Returns properties and multiunits filtered by user's city access
   *
   * Sources:
   * 1. Properties: multiunit_attributes + apartment_attributes
   * 2. Multiunits: Active multiunit_attributes only
   */
  async getProperties(userId: string): Promise<{
    properties: MobilePropertyDto[];
    multiunits: any[];
  }> {
    console.log(userId);

    // Fetch user from MongoDB to get their city access
    let userCities: string[] = [];
    try {
      const usersCollection = this.mongoConnection.collection('users');
      const objectId = new mongoose.Types.ObjectId(userId);
      const user = await usersCollection
        .findOne({ _id: objectId })
        .then((doc) => doc);

      if (
        user &&
        user.cities &&
        Array.isArray(user.cities) &&
        user.cities.length > 0
      ) {
        userCities = user.cities;
        console.log(`User has access to cities:`, userCities);
      } else {
        console.log(
          `User has no city restrictions (admin or unrestricted access)`,
        );
      }
    } catch (error) {
      this.logger.warn(`Failed to fetch user cities: ${error.message}`);
      // Continue with empty array (will show all properties)
    }

    // Get all multiunit properties with building and city
    const multiunitQuery = `
      SELECT 
        ma.multiunit_id as id,
        ma.listing_name as name,
        ma.multiunit_id as code,
        aa.building,
        ma.city
      FROM multiunit_attributes ma
      LEFT JOIN apartment_attributes aa ON aa.multiunit_id = ma.multiunit_id
      WHERE ma.listing_name IS NOT NULL 
        AND ma.multi_show_admin_portal = 1
        AND aa.show_admin_portal = 1
        AND (aa.apt_end_date IS NULL OR aa.apt_end_date > CURDATE())
      GROUP BY ma.multiunit_id, ma.listing_name, aa.building, ma.city
      ORDER BY ma.city, aa.building, ma.listing_name ASC
    `;
    const multiunitProperties = await this.dataSource.query(multiunitQuery);

    // Get all apartment internal names (for properties not in multiunit)
    const apartmentQuery = `
      SELECT DISTINCT
        aa.internal_name as id,
        COALESCE(ma.listing_name, aa.internal_name) as name,
        aa.internal_name as code,
        aa.building,
        ma.city
      FROM apartment_attributes aa
      INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      WHERE aa.internal_name IS NOT NULL
        AND aa.show_admin_portal = 1
        AND (aa.apt_end_date IS NULL OR aa.apt_end_date > CURDATE())
      ORDER BY ma.city, aa.building, name ASC
    `;
    const apartmentProperties = await this.dataSource.query(apartmentQuery);

    // Combine both lists
    let allProperties = [...multiunitProperties, ...apartmentProperties];

    // Filter by user's city access if they have restrictions
    if (userCities.length > 0) {
      allProperties = allProperties.filter((prop) => {
        // If property has a city, check if user has access to it
        if (prop.city) {
          return userCities.includes(prop.city);
        }
        // If property has no city, exclude it (user doesn't have access)
        return false;
      });
      console.log(
        `Filtered to ${allProperties.length} properties based on user's city access`,
      );
    }

    // Format properties
    const formattedProperties = allProperties
      .filter((prop) => prop.id && prop.name) // Filter out nulls
      .map((prop) => ({
        id: prop.id,
        name: `[${prop.code}] ${prop.name}${prop.building ? ' - ' + prop.building : ''}${prop.city ? ' (' + prop.city + ')' : ''}`,
        code: prop.code,
      }));

    // Get active multiunits for dropdown
    const activeMultiunitsQuery = `
      SELECT 
        ma.multiunit_id as id,
        ma.listing_name as name,
        ma.multiunit_id as code,
        aa.building,
        ma.city
      FROM multiunit_attributes ma
      LEFT JOIN apartment_attributes aa ON aa.multiunit_id = ma.multiunit_id
      WHERE ma.listing_name IS NOT NULL 
        AND ma.multi_show_admin_portal = 1
        AND aa.show_admin_portal = 1
        AND (aa.apt_end_date IS NULL OR aa.apt_end_date > CURDATE())
      GROUP BY ma.multiunit_id, ma.listing_name, aa.building, ma.city
      ORDER BY ma.city, aa.building, ma.listing_name ASC
    `;
    let multiunits = await this.dataSource.query(activeMultiunitsQuery);

    // Filter multiunits by user's city access if they have restrictions
    if (userCities.length > 0) {
      multiunits = multiunits.filter((mu) => {
        if (mu.city) {
          return userCities.includes(mu.city);
        }
        return false;
      });
      console.log(
        `Filtered to ${multiunits.length} multiunits based on user's city access`,
      );
    }

    // Format multiunits
    const formattedMultiunits = multiunits
      .filter((mu) => mu.id && mu.name)
      .map((mu) => ({
        id: mu.id,
        name: `[${mu.code}] ${mu.name}${mu.building ? ' - ' + mu.building : ''}${mu.city ? ' (' + mu.city + ')' : ''}`,
        code: mu.code,
        city: mu.city || '',
        building: mu.building || null,
      }));

    return {
      properties: formattedProperties,
      multiunits: formattedMultiunits,
    };
  }

  /**
   * Get categories and subcategories
   */
  async getCategories(): Promise<MobileCategoryDto[]> {
    // Get all unique categories with their subcategories
    const query = `
      SELECT DISTINCT
        category,
        subcategory
      FROM tasks
      WHERE category IS NOT NULL
      ORDER BY category, subcategory
    `;

    const result = await this.dataSource.query(query);

    // Group by category
    const categoriesMap = new Map<string, Set<string>>();

    result.forEach((row) => {
      if (!categoriesMap.has(row.category)) {
        categoriesMap.set(row.category, new Set());
      }
      if (row.subcategory) {
        categoriesMap.get(row.category).add(row.subcategory);
      }
    });

    // Convert to response format
    const categories: MobileCategoryDto[] = [];
    let categoryIndex = 1;

    categoriesMap.forEach((subcategories, categoryName) => {
      const subcategoryList: MobileSubcategoryDto[] = [];
      let subIndex = 1;

      subcategories.forEach((subName) => {
        subcategoryList.push({
          id: `sub_${categoryIndex}_${subIndex}`,
          name: subName,
        });
        subIndex++;
      });

      categories.push({
        id: `cat_${categoryIndex}`,
        name: this.formatCategoryName(categoryName),
        subcategories: subcategoryList,
      });

      categoryIndex++;
    });

    return categories;
  }

  /**
   * Bulk update task status
   */
  async bulkUpdateStatus(
    dto: BulkUpdateStatusDto,
    userId: string,
  ): Promise<{ updatedCount: number }> {
    if (!dto.taskIds || dto.taskIds.length === 0) {
      throw new BadRequestException('No task IDs provided');
    }

    const internalStatus = this.mapMobileStatusToInternal(dto.status);
    const placeholders = dto.taskIds.map(() => '?').join(',');

    // Verify all tasks belong to the user
    const verifyQuery = `
      SELECT COUNT(*) as count
      FROM tasks
      WHERE ID IN (${placeholders})
        AND assigned_user_id = ?
    `;

    const [verifyResult] = await this.dataSource.query(verifyQuery, [
      ...dto.taskIds,
      userId,
    ]);

    if (verifyResult.count !== dto.taskIds.length) {
      throw new BadRequestException(
        'Some tasks do not belong to this user or do not exist',
      );
    }

    // Update tasks
    const updateQuery = `
      UPDATE tasks
      SET status = ?, updated_at = NOW()
      WHERE ID IN (${placeholders})
        AND assigned_user_id = ?
    `;

    const result = await this.dataSource.query(updateQuery, [
      internalStatus,
      ...dto.taskIds,
      userId,
    ]);

    // Trigger checkout cleaning workflow for completed tasks with checkout-cleaning tag
    if (internalStatus === 'done' || internalStatus === 'completed') {
      // Get task details to check for checkout-cleaning tag
      const tasksQuery = `
        SELECT ID, tags
        FROM tasks
        WHERE ID IN (${placeholders})
      `;
      const tasks = await this.dataSource.query(tasksQuery, dto.taskIds);

      for (const task of tasks) {
        const tags = task.tags ? JSON.parse(task.tags) : [];
        if (Array.isArray(tags) && tags.includes('checkout-cleaning')) {
          this.logger.log(
            `🧹 Triggering checkout cleaning completion workflow for task ${task.ID}`,
          );
          // Run workflow asynchronously to not block the response
          this.checkoutCleaningCompletionService
            .handleCheckoutCleaningCompletion(task.ID)
            .catch((error) => {
              this.logger.error(
                `Checkout cleaning workflow failed for task ${task.ID}: ${error.message}`,
              );
            });
        }
      }
    }

    return {
      updatedCount: result.affectedRows || 0,
    };
  }

  /**
   * Bulk delete tasks
   */
  async bulkDeleteTasks(
    dto: BulkDeleteTasksDto,
    userId: string,
  ): Promise<{ deletedCount: number }> {
    if (!dto.taskIds || dto.taskIds.length === 0) {
      throw new BadRequestException('No task IDs provided');
    }

    const placeholders = dto.taskIds.map(() => '?').join(',');

    // Verify all tasks belong to the user
    const verifyQuery = `
      SELECT COUNT(*) as count
      FROM tasks
      WHERE ID IN (${placeholders})
        AND assigned_user_id = ?
    `;

    const [verifyResult] = await this.dataSource.query(verifyQuery, [
      ...dto.taskIds,
      userId,
    ]);

    if (verifyResult.count !== dto.taskIds.length) {
      throw new BadRequestException(
        'Some tasks do not belong to this user or do not exist',
      );
    }

    // Delete tasks
    const deleteQuery = `
      DELETE FROM tasks
      WHERE ID IN (${placeholders})
        AND assigned_user_id = ?
    `;

    const result = await this.dataSource.query(deleteQuery, [
      ...dto.taskIds,
      userId,
    ]);

    return {
      deletedCount: result.affectedRows || 0,
    };
  }

  // Helper methods

  private mapToMobileTask(task: any): MobileTaskDto {
    return {
      id: task.ID?.toString() || task.id?.toString(),
      title: task.name || 'Untitled Task',
      description: task.description || '',
      status: this.mapInternalStatusToMobile(task.status),
      priority: task.priority || 'medium',
      category: this.formatCategoryName(task.category) || 'General',
      createdAt: task.created_at,
      dueDate: task.due_date
        ? new Date(task.due_date).toISOString()
        : new Date().toISOString(),
      propertyId: task.propertyCode || task.link_id || '',
      propertyName: task.propertyName || task.link_id || 'Unknown Property',
      propertyCode: task.propertyCode || task.link_id || '',
      assignee: {
        id: task.assigned_user_id || '',
        name: task.assigneeName || 'User',
        email: task.assigneeEmail || '',
      },
      tags: this.parseTagsFromDatabase(task.tags),
    };
  }

  private parseTagsFromDatabase(tags: any): string[] {
    if (!tags) return [];
    if (Array.isArray(tags)) return tags;
    if (typeof tags === 'string') {
      try {
        const parsed = JSON.parse(tags);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  private mapInternalStatusToMobile(status: string): string {
    const statusMap = {
      todo: 'to_do',
      pending: 'to_do',
      in_progress: 'in_progress',
      under_review: 'in_review',
      done: 'done',
      completed: 'done',
    };

    return statusMap[status] || 'to_do';
  }

  private mapMobileStatusToInternal(status: string): string {
    const statusMap = {
      to_do: 'todo',
      in_progress: 'in_progress',
      in_review: 'under_review',
      done: 'done',
    };

    return statusMap[status] || 'todo';
  }

  private formatCategoryName(category: string): string {
    if (!category) return 'General';

    // Convert snake_case or camelCase to Title Case
    return category
      .replace(/_/g, ' ')
      .replace(/([A-Z])/g, ' $1')
      .split(' ')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ')
      .trim();
  }

  private buildDateFilter(dateFilter: string): string {
    switch (dateFilter) {
      case 'today':
        return `DATE(due_date) = CURDATE()`;

      case 'tomorrow':
        return `DATE(due_date) = DATE_ADD(CURDATE(), INTERVAL 1 DAY)`;

      case 'this_week':
        return `DATE(due_date) BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL (7 - DAYOFWEEK(CURDATE())) DAY)`;

      case 'next_week':
        const nextWeekStart = `DATE_ADD(CURDATE(), INTERVAL (8 - DAYOFWEEK(CURDATE())) DAY)`;
        const nextWeekEnd = `DATE_ADD(CURDATE(), INTERVAL (14 - DAYOFWEEK(CURDATE())) DAY)`;
        return `DATE(due_date) BETWEEN ${nextWeekStart} AND ${nextWeekEnd}`;

      case 'overdue':
        return `DATE(due_date) < CURDATE() AND due_date IS NOT NULL`;

      default:
        return '1=1'; // No filter
    }
  }
}
