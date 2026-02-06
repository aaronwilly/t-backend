/* eslint-disable prefer-const */
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  ExpendedTaskFilterDto,
  TaskFilterDto,
} from './dto/task-visualization.dto';
import { UsersService } from 'src/users/users.service';

@Injectable()
export class TaskVisualizationService {
  private readonly logger = new Logger(TaskVisualizationService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private userService: UsersService,
  ) {}

  async findAll(filters: TaskFilterDto) {
    // eslint-disable-next-line prefer-const
    let {
      status,
      engagement_status,
      task_parent,
      category,
      auto_generated,
      subcategory,
      tag,
      city,
    } = filters;

    const whereClauses = [];
    if (status?.length > 0) {
      if (typeof status === 'string') {
        status = [status];
      }
      whereClauses.push(`status IN ('${status.join("','")}')`);
    }
    if (engagement_status?.length > 0) {
      if (typeof engagement_status === 'string') {
        engagement_status = [engagement_status];
      }
      whereClauses.push(
        `engagement_status IN ('${engagement_status.join("','")}')`,
      );
    }
    if (task_parent?.length > 0) {
      if (typeof task_parent === 'string') {
        task_parent = [task_parent];
      }
      whereClauses.push(`task_parent IN ('${task_parent.join("','")}')`);
    }
    if (category?.length > 0) {
      if (typeof category === 'string') {
        category = [category];
      }
      whereClauses.push(`category IN ('${category.join("','")}')`);
    }

    if (subcategory?.length > 0) {
      if (typeof subcategory === 'string') {
        subcategory = [subcategory];
      }
      whereClauses.push(`subcategory IN ('${subcategory.join("','")}')`);
    }

    if (tag?.length > 0) {
      if (typeof tag === 'string') {
        tag = [tag];
      }
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

      const tagConditions = tag
        .map((t) => `JSON_CONTAINS(tags, JSON_QUOTE("${esc(t)}"))`)
        .join(' OR ');

      whereClauses.push(`(${tagConditions})`);
    }

    if (city?.length > 0) {
      if (typeof city === 'string') {
        city = [city];
      }
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const cityConditions = `
      (CASE
        WHEN task_parent = 'reservation' THEN (
          SELECT ma.city 
          FROM reservations r 
          JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id 
          WHERE r.reservation_id = link_id
        )
        WHEN task_parent = 'internal_name' THEN (
          SELECT ma.city 
          FROM apartment_attributes aa
          JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id 
          WHERE aa.internal_name = link_id
        )
        WHEN task_parent = 'building' THEN (
          SELECT b.city 
          FROM buildings b 
          WHERE b.building_id = link_id
        )
        WHEN task_parent = 'city' THEN CAST(link_id AS CHAR)
        ELSE NULL
      END) IN ('${city.map(esc).join("','")}')
    `;
      whereClauses.push(cityConditions);
    }

    if (!!auto_generated) {
      whereClauses.push(`auto_generated = ${auto_generated}`);
    }

    if (filters?.dateFrom) {
      whereClauses.push(`created_at >= '${filters.dateFrom}'`);
    }

    if (filters?.dateTo) {
      whereClauses.push(`created_at <= '${filters.dateTo}'`);
    }

    // Combine WHERE clauses or set a default if none exist
    const whereClause =
      whereClauses?.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const sql = `
    SELECT 
      COUNT(*) AS total_tasks,
      COUNT(DISTINCT assigned_user_id) AS total_users,
      ROUND(COUNT(*) / NULLIF(COUNT(DISTINCT assigned_user_id), 0), 2) AS avg_tasks_per_user,
      SUM(CASE WHEN status = 'confirm' THEN 1 ELSE 0 END) AS confirm_count,
      SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done_count,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
      SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected_count,
      SUM(CASE WHEN status = 'todo' THEN 1 ELSE 0 END) AS todo_count
    FROM tasks
    ${whereClause};
  `;

    const rows = await this.dataSource.query(sql);
    return (
      rows?.[0] ?? {
        total_tasks: 0,
        total_users: 0,
        avg_tasks_per_user: null,
        confirm_count: 0,
        done_count: 0,
        pending_count: 0,
        rejected_count: 0,
        todo_count: 0,
      }
    );
  }

  async findAllByUser(filters: TaskFilterDto = {}) {
    let {
      status,
      engagement_status,
      task_parent,
      category,
      auto_generated,
      subcategory,
      tag,
      city,
    } = filters;

    const whereClauses = [];
    if (status?.length > 0) {
      if (typeof status === 'string') {
        status = [status];
      }
      whereClauses.push(`status IN ('${status.join("','")}')`);
    }
    if (engagement_status?.length > 0) {
      if (typeof engagement_status === 'string') {
        engagement_status = [engagement_status];
      }
      whereClauses.push(
        `engagement_status IN ('${engagement_status.join("','")}')`,
      );
    }
    if (task_parent?.length > 0) {
      if (typeof task_parent === 'string') {
        task_parent = [task_parent];
      }
      whereClauses.push(`task_parent IN ('${task_parent.join("','")}')`);
    }
    if (category?.length > 0) {
      if (typeof category === 'string') {
        category = [category];
      }
      whereClauses.push(`category IN ('${category.join("','")}')`);
    }

    if (subcategory?.length > 0) {
      if (typeof subcategory === 'string') {
        subcategory = [subcategory];
      }
      whereClauses.push(`subcategory IN ('${subcategory.join("','")}')`);
    }

    if (tag?.length > 0) {
      if (typeof tag === 'string') {
        tag = [tag];
      }
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

      const tagConditions = tag
        .map((t) => `JSON_CONTAINS(tags, JSON_QUOTE("${esc(t)}"))`)
        .join(' OR ');

      whereClauses.push(`(${tagConditions})`);
    }

    if (city?.length > 0) {
      if (typeof city === 'string') {
        city = [city];
      }
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const cityConditions = `
      (CASE
        WHEN task_parent = 'reservation' THEN (
          SELECT ma.city 
          FROM reservations r 
          JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id 
          WHERE r.reservation_id = link_id
        )
        WHEN task_parent = 'internal_name' THEN (
          SELECT ma.city 
          FROM apartment_attributes aa
          JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id 
          WHERE aa.internal_name = link_id
        )
        WHEN task_parent = 'building' THEN (
          SELECT b.city 
          FROM buildings b 
          WHERE b.building_id = link_id
        )
        WHEN task_parent = 'city' THEN CAST(link_id AS CHAR)
        ELSE NULL
      END) IN ('${city.map(esc).join("','")}')
    `;
      whereClauses.push(cityConditions);
    }

    if (!!auto_generated) {
      whereClauses.push(`auto_generated = ${auto_generated}`);
    }
    if (filters?.dateFrom) {
      whereClauses.push(`created_at >= '${filters.dateFrom}'`);
    }

    if (filters?.dateTo) {
      whereClauses.push(`created_at <= '${filters.dateTo}'`);
    }

    // Combine WHERE clauses or set a default if none exist
    const whereClause =
      whereClauses?.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const sql = `
    SELECT 
  CASE 
    WHEN assigned_user_id IS NULL OR assigned_user_id = '' THEN 'Unassigned'
    ELSE assigned_user_id
  END AS user,
  COUNT(*) AS task_count,
  SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done_count,
  SUM(CASE WHEN status = 'confirm' THEN 1 ELSE 0 END) AS confirm_count,
  SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
  SUM(CASE WHEN status = 'todo' THEN 1 ELSE 0 END) AS todo_count,
  SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected_count
FROM tasks
${whereClause}
GROUP BY user
ORDER BY task_count DESC;
  `;

    const rows = await this.dataSource.query(sql);
    const user = await this.userService.getBreezewayUserMappings();
    const userMapping = user.reduce((acc, curr) => {
      acc[curr.user_id] = curr.username;
      return acc;
    });
    rows.map((r) => {
      r.user_id = r.user;
      r.user = userMapping[r.user] ?? r.user;
    });
    return rows || [];
  }

  async findAllByReservation(filters: TaskFilterDto) {
    let {
      status,
      engagement_status,
      task_parent,
      category,
      auto_generated,
      subcategory,
      tag,
      city,
    } = filters;

    const whereClauses = [];
    if (status?.length > 0) {
      if (typeof status === 'string') {
        status = [status];
      }
      whereClauses.push(`status IN ('${status.join("','")}')`);
    }
    if (engagement_status?.length > 0) {
      if (typeof engagement_status === 'string') {
        engagement_status = [engagement_status];
      }
      whereClauses.push(
        `engagement_status IN ('${engagement_status.join("','")}')`,
      );
    }
    if (task_parent?.length > 0) {
      if (typeof task_parent === 'string') {
        task_parent = [task_parent];
      }
      whereClauses.push(`task_parent IN ('${task_parent.join("','")}')`);
    }
    if (category?.length > 0) {
      if (typeof category === 'string') {
        category = [category];
      }
      whereClauses.push(`category IN ('${category.join("','")}')`);
    }

    if (subcategory?.length > 0) {
      if (typeof subcategory === 'string') {
        subcategory = [subcategory];
      }
      whereClauses.push(`subcategory IN ('${subcategory.join("','")}')`);
    }

    if (tag?.length > 0) {
      if (typeof tag === 'string') {
        tag = [tag];
      }
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

      const tagConditions = tag
        .map((t) => `JSON_CONTAINS(tags, JSON_QUOTE("${esc(t)}"))`)
        .join(' OR ');

      whereClauses.push(`(${tagConditions})`);
    }

    if (city?.length > 0) {
      if (typeof city === 'string') {
        city = [city];
      }
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const cityConditions = `
      (CASE
        WHEN task_parent = 'reservation' THEN (
          SELECT ma.city 
          FROM reservations r 
          JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id 
          WHERE r.reservation_id = link_id
        )
        WHEN task_parent = 'internal_name' THEN (
          SELECT ma.city 
          FROM apartment_attributes aa
          JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id 
          WHERE aa.internal_name = link_id
        )
        WHEN task_parent = 'building' THEN (
          SELECT b.city 
          FROM buildings b 
          WHERE b.building_id = link_id
        )
        WHEN task_parent = 'city' THEN CAST(link_id AS CHAR)
        ELSE NULL
      END) IN ('${city.map(esc).join("','")}')
    `;
      whereClauses.push(cityConditions);
    }

    if (!!auto_generated) {
      whereClauses.push(`auto_generated = ${auto_generated}`);
    }

    if (filters?.dateFrom) {
      whereClauses.push(`t.created_at >= '${filters.dateFrom}'`);
    }

    if (filters?.dateTo) {
      whereClauses.push(`t.created_at <= '${filters.dateTo}'`);
    }

    // Combine WHERE clauses or set a default if none exist
    const whereClause =
      whereClauses?.length > 0
        ? `WHERE t.task_parent = 'reservation' AND t.link_id IS NOT NULL AND ${whereClauses.join(' AND ')}`
        : `WHERE t.task_parent = 'reservation' AND t.link_id IS NOT NULL`;

    const sql = `
    SELECT 
  t.link_id,
  r.name,
  r.sur_name,
  COUNT(*) AS task_count,
  SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS done_count,
  SUM(CASE WHEN t.status = 'confirm' THEN 1 ELSE 0 END) AS confirm_count,
  SUM(CASE WHEN t.status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
  SUM(CASE WHEN t.status = 'todo' THEN 1 ELSE 0 END) AS todo_count,
  SUM(CASE WHEN t.status = 'rejected' THEN 1 ELSE 0 END) AS rejected_count
FROM tasks t
LEFT JOIN reservations r ON t.link_id = r.reservation_id
${whereClause}
GROUP BY t.link_id, r.name, r.sur_name
ORDER BY task_count DESC;
  `;

    const rows = await this.dataSource.query(sql);
    return rows || [];
  }

  async findAllByProperty(filters: TaskFilterDto) {
    let {
      status,
      engagement_status,
      task_parent,
      category,
      auto_generated,
      subcategory,
      tag,
      city,
    } = filters;

    const whereClauses = [];
    if (status?.length > 0) {
      if (typeof status === 'string') {
        status = [status];
      }
      whereClauses.push(`status IN ('${status.join("','")}')`);
    }
    if (engagement_status?.length > 0) {
      if (typeof engagement_status === 'string') {
        engagement_status = [engagement_status];
      }
      whereClauses.push(
        `engagement_status IN ('${engagement_status.join("','")}')`,
      );
    }
    if (task_parent?.length > 0) {
      if (typeof task_parent === 'string') {
        task_parent = [task_parent];
      }
      whereClauses.push(`task_parent IN ('${task_parent.join("','")}')`);
    }
    if (category?.length > 0) {
      if (typeof category === 'string') {
        category = [category];
      }
      whereClauses.push(`category IN ('${category.join("','")}')`);
    }

    if (subcategory?.length > 0) {
      if (typeof subcategory === 'string') {
        subcategory = [subcategory];
      }
      whereClauses.push(`subcategory IN ('${subcategory.join("','")}')`);
    }

    const buildings = await this.dataSource.query(
      `SELECT building_id, building_name FROM buildings`,
    );

    if (tag?.length > 0) {
      if (typeof tag === 'string') {
        tag = [tag];
      }
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

      const tagConditions = tag
        .map((t) => `JSON_CONTAINS(tags, JSON_QUOTE("${esc(t)}"))`)
        .join(' OR ');

      whereClauses.push(`(${tagConditions})`);
    }

    if (city?.length > 0) {
      if (typeof city === 'string') {
        city = [city];
      }
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const cityConditions = `
      (CASE
        WHEN task_parent = 'reservation' THEN (
          SELECT ma.city 
          FROM reservations r 
          JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id 
          WHERE r.reservation_id = link_id
        )
        WHEN task_parent = 'internal_name' THEN (
          SELECT ma.city 
          FROM apartment_attributes aa
          JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id 
          WHERE aa.internal_name = link_id
        )
        WHEN task_parent = 'building' THEN (
          SELECT b.city 
          FROM buildings b 
          WHERE b.building_id = link_id
        )
        WHEN task_parent = 'city' THEN CAST(link_id AS CHAR)
        ELSE NULL
      END) IN ('${city.map(esc).join("','")}')
    `;
      whereClauses.push(cityConditions);
    }

    if (!!auto_generated) {
      whereClauses.push(`auto_generated = ${auto_generated}`);
    }

    if (filters?.dateFrom) {
      whereClauses.push(`t.created_at >= '${filters.dateFrom}'`);
    }

    if (filters?.dateTo) {
      whereClauses.push(`t.created_at <= '${filters.dateTo}'`);
    }

    // Combine WHERE clauses or set a default if none exist
    const whereClause =
      whereClauses?.length > 0
        ? `WHERE t.task_parent = 'building' AND t.link_id IS NOT NULL AND ${whereClauses.join(' AND ')}`
        : `WHERE t.task_parent = 'building' AND t.link_id IS NOT NULL`;

    const sql = `
    SELECT 
  t.link_id,
  COUNT(*) AS task_count,
  SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS done_count,
  SUM(CASE WHEN t.status = 'confirm' THEN 1 ELSE 0 END) AS confirm_count,
  SUM(CASE WHEN t.status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
  SUM(CASE WHEN t.status = 'todo' THEN 1 ELSE 0 END) AS todo_count,
  SUM(CASE WHEN t.status = 'rejected' THEN 1 ELSE 0 END) AS rejected_count
FROM tasks t
LEFT JOIN buildings b ON t.link_id = b.building_id
${whereClause}
GROUP BY COALESCE(b.building_name, t.link_id)
ORDER BY task_count DESC;
  `;

    const rows = await this.dataSource.query(sql);
    rows.map((r: any) => {
      const building = buildings.find((b: any) => b.building_id === r.link_id);
      if (building) {
        r.link_id = building.building_name;
      }
    });
    return rows || [];
  }
  async findTrend(filters: TaskFilterDto) {
    let {
      engagement_status,
      task_parent,
      category,
      auto_generated,
      status,
      dateFrom,
      dateTo,
      subcategory,
      tag,
      city,
    } = filters;

    const whereClauses = [];
    if (status?.length > 0) {
      if (typeof status === 'string') {
        status = [status];
      }
      whereClauses.push(`status IN ('${status.join("','")}')`);
    }
    if (engagement_status?.length > 0) {
      if (typeof engagement_status === 'string') {
        engagement_status = [engagement_status];
      }
      whereClauses.push(
        `engagement_status IN ('${engagement_status.join("','")}')`,
      );
    }
    if (task_parent?.length > 0) {
      if (typeof task_parent === 'string') {
        task_parent = [task_parent];
      }
      whereClauses.push(`task_parent IN ('${task_parent.join("','")}')`);
    }
    if (category?.length > 0) {
      if (typeof category === 'string') {
        category = [category];
      }
      whereClauses.push(`category IN ('${category.join("','")}')`);
    }

    if (subcategory?.length > 0) {
      if (typeof subcategory === 'string') {
        subcategory = [subcategory];
      }
      whereClauses.push(`subcategory IN ('${subcategory.join("','")}')`);
    }

    if (tag?.length > 0) {
      if (typeof tag === 'string') {
        tag = [tag];
      }
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

      const tagConditions = tag
        .map((t) => `JSON_CONTAINS(tags, JSON_QUOTE("${esc(t)}"))`)
        .join(' OR ');

      whereClauses.push(`(${tagConditions})`);
    }

    if (city?.length > 0) {
      if (typeof city === 'string') {
        city = [city];
      }
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const cityConditions = `
      (CASE
        WHEN task_parent = 'reservation' THEN (
          SELECT ma.city 
          FROM reservations r 
          JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id 
          WHERE r.reservation_id = link_id
        )
        WHEN task_parent = 'internal_name' THEN (
          SELECT ma.city 
          FROM apartment_attributes aa
          JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id 
          WHERE aa.internal_name = link_id
        )
        WHEN task_parent = 'building' THEN (
          SELECT b.city 
          FROM buildings b 
          WHERE b.building_id = link_id
        )
        WHEN task_parent = 'city' THEN CAST(link_id AS CHAR)
        ELSE NULL
      END) IN ('${city.map(esc).join("','")}')
    `;
      whereClauses.push(cityConditions);
    }

    if (!!auto_generated) {
      whereClauses.push(`auto_generated = ${auto_generated}`);
    }

    if (dateFrom?.length) {
      whereClauses.push(`t.created_at >= '${filters.dateFrom}'`);
    }

    if (dateTo?.length) {
      whereClauses.push(`t.created_at <= '${filters.dateTo}'`);
    }

    const whereClause = whereClauses.length
      ? `WHERE t.status = 'done' AND ${whereClauses.join(' AND ')}`
      : `WHERE t.status = 'done'`;

    // WEEKLY: formatted as Week 28 (2025)
    const weeklySql = `
    SELECT
      CONCAT('W',-WEEK(t.created_at, 3), '(', YEAR(t.created_at), ')') AS week_label,
      COUNT(*) AS done_count
    FROM tasks t
    ${whereClause}
    GROUP BY week_label
    ORDER BY MIN(t.created_at)
  `;

    // MONTHLY: formatted as July 2025
    const monthlySql = `
    SELECT
      DATE_FORMAT(t.created_at, '%M %Y') AS month_label,
      COUNT(*) AS done_count
    FROM tasks t
    ${whereClause}
    GROUP BY month_label
    ORDER BY MIN(t.created_at)
  `;

    const [weeklyRows, monthlyRows] = await Promise.all([
      this.dataSource.query(weeklySql),
      this.dataSource.query(monthlySql),
    ]);

    return {
      weekly: weeklyRows.map((r) => ({
        label: r.week_label,
        done_count: Number(r.done_count) || 0,
      })),
      monthly: monthlyRows.map((r) => ({
        label: r.month_label,
        done_count: Number(r.done_count) || 0,
      })),
    };
  }

  async FindAllByUserExpanded(filters: ExpendedTaskFilterDto = {}) {
    let {
      status,
      engagement_status,
      task_parent,
      category,
      auto_generated,
      subcategory,
      tag,
      city,
      dateFrom,
      dateTo,
      assignedUserId,
      page = 1,
      limit = 10,
    } = filters;

    const whereClauses = [];

    if (status?.length > 0) {
      if (typeof status === 'string') status = [status];
      whereClauses.push(`status IN ('${status.join("','")}')`);
    }

    if (engagement_status?.length > 0) {
      if (typeof engagement_status === 'string')
        engagement_status = [engagement_status];
      whereClauses.push(
        `engagement_status IN ('${engagement_status.join("','")}')`,
      );
    }

    if (task_parent?.length > 0) {
      if (typeof task_parent === 'string') task_parent = [task_parent];
      whereClauses.push(`task_parent IN ('${task_parent.join("','")}')`);
    }

    if (category?.length > 0) {
      if (typeof category === 'string') category = [category];
      whereClauses.push(`category IN ('${category.join("','")}')`);
    }

    if (subcategory?.length > 0) {
      if (typeof subcategory === 'string') subcategory = [subcategory];
      whereClauses.push(`subcategory IN ('${subcategory.join("','")}')`);
    }

    if (tag?.length > 0) {
      if (typeof tag === 'string') tag = [tag];
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const tagConditions = tag
        .map((t) => `JSON_CONTAINS(tags, JSON_QUOTE("${esc(t)}"))`)
        .join(' OR ');
      whereClauses.push(`(${tagConditions})`);
    }

    if (city?.length > 0) {
      if (typeof city === 'string') city = [city];
      const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const cityConditions = `
      (CASE
        WHEN task_parent = 'reservation' THEN (
          SELECT ma.city 
          FROM reservations r 
          JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id 
          WHERE r.reservation_id = link_id
        )
        WHEN task_parent = 'internal_name' THEN (
          SELECT ma.city 
          FROM apartment_attributes aa
          JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id 
          WHERE aa.internal_name = link_id
        )
        WHEN task_parent = 'building' THEN (
          SELECT b.city 
          FROM buildings b 
          WHERE b.building_id = link_id
        )
        WHEN task_parent = 'city' THEN CAST(link_id AS CHAR)
        ELSE NULL
      END) IN ('${city.map(esc).join("','")}')
    `;
      whereClauses.push(cityConditions);
    }

    if (
      auto_generated !== undefined &&
      auto_generated !== null &&
      auto_generated !== false
    ) {
      whereClauses.push(`auto_generated = ${auto_generated}`);
    }

    if (dateFrom) whereClauses.push(`created_at >= '${dateFrom}'`);
    if (dateTo) whereClauses.push(`created_at <= '${dateTo}'`);

    if (assignedUserId) {
      if (assignedUserId === 'Unassigned') {
        whereClauses.push(
          `(assigned_user_id IS NULL OR assigned_user_id = '')`,
        );
      } else {
        whereClauses.push(`assigned_user_id = '${assignedUserId}'`);
      }
    }

    const whereClause =
      whereClauses?.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const offset = (page - 1) * limit;

    const sql = `
    SELECT 
      t.*,
      CASE 
        WHEN t.assigned_user_id IS NULL OR t.assigned_user_id = '' THEN 'Unassigned'
        ELSE t.assigned_user_id
      END AS user_id_or_unassigned
    FROM tasks t
    ${whereClause}
    LIMIT ${limit} OFFSET ${offset}
  `;

    const countSql = `
    SELECT COUNT(*) AS total
    FROM tasks
    ${whereClause}
  `;

    const data = await this.dataSource.query(sql);
    const [{ total }] = await this.dataSource.query(countSql);

    const user = await this.userService.getBreezewayUserMappings();
    const userMapping = user.reduce(
      (acc, curr) => {
        acc[curr.user_id] = curr.username;
        return acc;
      },
      {} as Record<string, string>,
    );

    const rows = data.map((r: any) => {
      const uid = r.assigned_user_id || 'Unassigned';
      return {
        ...r,
        assigned_username: userMapping[uid] ?? uid,
      };
    });

    return {
      data: rows,
      meta: {
        page,
        limit,
        total: Number(total) || 0,
        total_pages: Math.ceil((Number(total) || 0) / limit),
      },
    };
  }
}
