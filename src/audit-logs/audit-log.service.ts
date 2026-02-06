import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async recordChange(params: {
    table_name: string;
    record_id: string;
    field_name: string;
    old_value: string | null;
    new_value: string | null;
    changed_by: string | null;
  }) {
    const query = `
      insert into reservation_history.audit_log
      (table_name, record_id, field_name, old_value, new_value, changed_by)
      values (?, ?, ?, ?, ?, ?)
    `;

    const args = [
      params.table_name,
      params.record_id,
      params.field_name,
      params.old_value,
      params.new_value,
      params.changed_by,
    ];

    try {
      await this.dataSource.query(query, args);
      return { ok: true };
    } catch (err) {
      this.logger.error('audit log insert failed', err);
      return { ok: false, error: err.message };
    }
  }
}
