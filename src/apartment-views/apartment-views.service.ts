import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface ApartmentView {
  id: number;
  name: string;
  description?: string | null;
  filters: any;
  default_sort_field?: string | null;
  default_sort_order?: 'ASC' | 'DESC' | null;
  page_id?: number | null;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class ApartmentViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findAll(): Promise<ApartmentView[]> {
    const query = `
      SELECT
        id,
        name,
        description,
        filters,
        default_sort_field,
        default_sort_order,
        page_id,
        created_at,
        updated_at
      FROM apartment_views
      ORDER BY id ASC
    `;

    const rows = await this.dataSource.query(query);

    return rows.map((row: any) => ({
      ...row,
      filters: this.parseJsonField(row.filters),
    }));
  }

  async findOne(id: number): Promise<ApartmentView> {
    const query = `
      SELECT
        id,
        name,
        description,
        filters,
        default_sort_field,
        default_sort_order,
        page_id,
        created_at,
        updated_at
      FROM apartment_views
      WHERE id = ?
      LIMIT 1
    `;

    const rows = await this.dataSource.query(query, [id]);

    if (!rows.length) {
      throw new NotFoundException(`Apartment view with id ${id} not found`);
    }

    const row = rows[0];

    return {
      ...row,
      filters: this.parseJsonField(row.filters),
    };
  }

  async create(payload: {
    name: string;
    description?: string;
    filters?: any;
    default_sort_field?: string;
    default_sort_order?: 'ASC' | 'DESC';
    page_id?: number;
  }): Promise<ApartmentView> {
    const query = `
      INSERT INTO apartment_views (
        name,
        description,
        filters,
        default_sort_field,
        default_sort_order,
        page_id
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `;

    const filtersJson =
      payload.filters !== undefined ? JSON.stringify(payload.filters) : null;

    const params = [
      payload.name,
      payload.description ?? null,
      filtersJson,
      payload.default_sort_field ?? null,
      payload.default_sort_order ?? null,
      payload.page_id ?? null,
    ];

    const result = await this.dataSource.query(query, params);

    const insertedId = result.insertId as number;

    return this.findOne(insertedId);
  }

  async update(
    id: number,
    payload: {
      name?: string;
      description?: string | null;
      filters?: any;
      default_sort_field?: string | null;
      default_sort_order?: 'ASC' | 'DESC' | null;
      page_id?: number | null;
    },
  ): Promise<ApartmentView> {
    // First, ensure the record exists
    await this.findOne(id);

    const fields: string[] = [];
    const params: any[] = [];

    if (payload.name !== undefined) {
      fields.push('name = ?');
      params.push(payload.name);
    }

    if (payload.description !== undefined) {
      fields.push('description = ?');
      params.push(payload.description);
    }

    if (payload.filters !== undefined) {
      fields.push('filters = ?');
      params.push(JSON.stringify(payload.filters));
    }

    if (payload.default_sort_field !== undefined) {
      fields.push('default_sort_field = ?');
      params.push(payload.default_sort_field);
    }

    if (payload.default_sort_order !== undefined) {
      fields.push('default_sort_order = ?');
      params.push(payload.default_sort_order);
    }

    if (payload.page_id !== undefined) {
      fields.push('page_id = ?');
      params.push(payload.page_id);
    }

    if (!fields.length) {
      // Nothing to update, just return current record
      return this.findOne(id);
    }

    const query = `
      UPDATE apartment_views
      SET ${fields.join(', ')}
      WHERE id = ?
    `;

    params.push(id);

    await this.dataSource.query(query, params);

    return this.findOne(id);
  }

  async remove(id: number): Promise<void> {
    const query = `
      DELETE FROM apartment_views
      WHERE id = ?
    `;

    const result = await this.dataSource.query(query, [id]);

    if (result.affectedRows === 0) {
      throw new NotFoundException(`Apartment view with id ${id} not found`);
    }
  }

  private parseJsonField(value: any) {
    if (value === null || value === undefined) {
      return null;
    }

    if (typeof value === 'object') {
      return value;
    }

    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
}
