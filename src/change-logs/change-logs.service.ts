import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  LogChangeDto,
  BulkLogChangeDto,
  TableName,
} from './dto/log-change.dto';
import {
  QueryChangeLogsDto,
  ChangeLogsPaginatedResponseDto,
} from './dto/query-change-logs.dto';

@Injectable()
export class ChangeLogsService {
  private readonly logger = new Logger(ChangeLogsService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Log a single change to a database table
   */
  async logChange(dto: LogChangeDto): Promise<void> {
    try {
      // Convert values to strings for storage
      const oldValueStr =
        dto.oldValue !== undefined && dto.oldValue !== null
          ? String(dto.oldValue)
          : null;
      const newValueStr =
        dto.newValue !== undefined && dto.newValue !== null
          ? String(dto.newValue)
          : null;

      // Only log if values are actually different
      if (oldValueStr === newValueStr) {
        this.logger.debug(
          `Skipping log for ${dto.tableName}.${dto.fieldName} - values are the same`,
        );
        return;
      }

      const metadataStr = dto.metadata ? JSON.stringify(dto.metadata) : null;

      await this.dataSource.query(
        `
        INSERT INTO change_logs (
          table_name, record_id, field_name, old_value, new_value,
          changed_by, source, reservation_id, ip_address, user_agent, metadata
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        [
          dto.tableName,
          dto.recordId,
          dto.fieldName,
          oldValueStr,
          newValueStr,
          dto.changedBy || null,
          dto.source || null,
          dto.reservationId || null,
          dto.ipAddress || null,
          dto.userAgent || null,
          metadataStr,
        ],
      );

      this.logger.log(
        `Change logged: ${dto.tableName}.${dto.fieldName} for ${dto.recordId} by ${dto.changedBy || 'system'}`,
      );
    } catch (error) {
      this.logger.error(`Failed to log change: ${error.message}`, error.stack);
      // Don't throw - logging failures shouldn't break the main operation
    }
  }

  /**
   * Log multiple changes in bulk (more efficient than individual logs)
   */
  async logBulkChanges(dto: BulkLogChangeDto): Promise<void> {
    if (!dto.changes || dto.changes.length === 0) {
      return;
    }

    try {
      const values: any[] = [];
      const placeholders: string[] = [];

      for (const change of dto.changes) {
        const oldValueStr =
          change.oldValue !== undefined && change.oldValue !== null
            ? String(change.oldValue)
            : null;
        const newValueStr =
          change.newValue !== undefined && change.newValue !== null
            ? String(change.newValue)
            : null;

        // Skip if values are the same
        if (oldValueStr === newValueStr) {
          continue;
        }

        placeholders.push('(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        values.push(
          dto.tableName,
          dto.recordId,
          change.fieldName,
          oldValueStr,
          newValueStr,
          dto.changedBy || null,
          dto.source || null,
          dto.reservationId || null,
          null, // ip_address
          null, // user_agent
          dto.metadata ? JSON.stringify(dto.metadata) : null,
        );
      }

      if (placeholders.length === 0) {
        this.logger.debug('No actual changes to log');
        return;
      }

      await this.dataSource.query(
        `
        INSERT INTO change_logs (
          table_name, record_id, field_name, old_value, new_value,
          changed_by, source, reservation_id, ip_address, user_agent, metadata
        ) VALUES ${placeholders.join(', ')}
      `,
        values,
      );

      this.logger.log(
        `Bulk logged ${placeholders.length} changes for ${dto.tableName}.${dto.recordId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to log bulk changes: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Helper method specifically for apartment_attributes changes
   */
  async logApartmentAttributeChange(
    internalName: string,
    fieldName: string,
    oldValue: any,
    newValue: any,
    changedBy?: string,
    source?: string,
    reservationId?: string,
  ): Promise<void> {
    await this.logChange({
      tableName: TableName.APARTMENT_ATTRIBUTES,
      recordId: internalName,
      fieldName,
      oldValue,
      newValue,
      changedBy,
      source,
      reservationId,
    });
  }

  /**
   * Helper method specifically for multiunit_attributes changes
   */
  async logMultiunitAttributeChange(
    multiunitId: string,
    fieldName: string,
    oldValue: any,
    newValue: any,
    changedBy?: string,
    source?: string,
    reservationId?: string,
    internalName?: string,
  ): Promise<void> {
    await this.logChange({
      tableName: TableName.MULTIUNIT_ATTRIBUTES,
      recordId: multiunitId,
      fieldName,
      oldValue,
      newValue,
      changedBy,
      source,
      reservationId,
      metadata: internalName ? { internalName } : undefined,
    });
  }

  /**
   * Helper method specifically for buildings changes
   */
  async logBuildingChange(
    buildingId: string,
    fieldName: string,
    oldValue: any,
    newValue: any,
    changedBy?: string,
    source?: string,
  ): Promise<void> {
    await this.logChange({
      tableName: TableName.BUILDINGS,
      recordId: buildingId,
      fieldName,
      oldValue,
      newValue,
      changedBy,
      source,
    });
  }

  /**
   * Helper method specifically for listings changes (MongoDB)
   */
  async logListingChange(
    listingId: string,
    fieldName: string,
    oldValue: any,
    newValue: any,
    changedBy?: string,
    source?: string,
  ): Promise<void> {
    await this.logChange({
      tableName: TableName.LISTINGS,
      recordId: listingId,
      fieldName,
      oldValue,
      newValue,
      changedBy,
      source,
    });
  }

  /**
   * Query change logs with filters and pagination
   */
  async queryChangeLogs(
    query: QueryChangeLogsDto,
  ): Promise<ChangeLogsPaginatedResponseDto> {
    const { page = 1, limit = 50 } = query;
    const offset = (page - 1) * limit;

    // Build WHERE clause
    const whereClauses: string[] = [];
    const params: any[] = [];

    // Search across multiple fields
    if (query.search) {
      const searchPattern = `%${query.search}%`;
      whereClauses.push(
        '(record_id LIKE ? OR field_name LIKE ? OR old_value LIKE ? OR new_value LIKE ? OR changed_by LIKE ?)',
      );
      params.push(
        searchPattern,
        searchPattern,
        searchPattern,
        searchPattern,
        searchPattern,
      );
    }

    if (query.tableName) {
      whereClauses.push('table_name = ?');
      params.push(query.tableName);
    }

    if (query.recordId) {
      whereClauses.push('record_id LIKE ?');
      params.push(`%${query.recordId}%`);
    }

    if (query.fieldName) {
      whereClauses.push('field_name LIKE ?');
      params.push(`%${query.fieldName}%`);
    }

    if (query.changedBy) {
      whereClauses.push('changed_by LIKE ?');
      params.push(`%${query.changedBy}%`);
    }

    if (query.source) {
      whereClauses.push('source LIKE ?');
      params.push(`%${query.source}%`);
    }

    if (query.reservationId) {
      whereClauses.push('reservation_id LIKE ?');
      params.push(`%${query.reservationId}%`);
    }

    if (query.dateFrom) {
      whereClauses.push('DATE(changed_at) >= ?');
      params.push(query.dateFrom);
    }

    if (query.dateTo) {
      whereClauses.push('DATE(changed_at) <= ?');
      params.push(query.dateTo);
    }

    // Always exclude internal _row_update field
    whereClauses.push("field_name <> '_row_update'");

    const whereClause =
      whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // Get total count
    const [countResult] = await this.dataSource.query(
      `SELECT COUNT(*) as total FROM change_logs ${whereClause}`,
      params,
    );
    const total = countResult.total;

    // Get paginated data
    const data = await this.dataSource.query(
      `
      SELECT 
        id, table_name as tableName, record_id as recordId, field_name as fieldName,
        old_value as oldValue, new_value as newValue, changed_by as changedBy,
        changed_at as changedAt, source, reservation_id as reservationId,
        ip_address as ipAddress, user_agent as userAgent, metadata
      FROM change_logs
      ${whereClause}
      ORDER BY changed_at DESC
      LIMIT ? OFFSET ?
    `,
      [...params, +limit, +offset],
    );

    // Parse metadata JSON (only if it's a string, MySQL JSON type returns object)
    const formattedData = data.map((row) => ({
      ...row,
      metadata:
        typeof row.metadata === 'string'
          ? JSON.parse(row.metadata)
          : row.metadata,
    }));

    return {
      data: formattedData,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Get change history for a specific record
   */
  async getRecordHistory(
    tableName: TableName,
    recordId: string,
  ): Promise<any[]> {
    const logs = await this.dataSource.query(
      `
      SELECT 
        id, table_name as tableName, record_id as recordId, field_name as fieldName,
        old_value as oldValue, new_value as newValue, changed_by as changedBy,
        changed_at as changedAt, source, reservation_id as reservationId,
        metadata
      FROM change_logs
      WHERE table_name = ? AND record_id = ? AND field_name <> '_row_update'
      ORDER BY changed_at DESC
    `,
      [tableName, recordId],
    );

    return logs.map((row) => ({
      ...row,
      metadata:
        typeof row.metadata === 'string'
          ? JSON.parse(row.metadata)
          : row.metadata,
    }));
  }

  /**
   * Get recent changes (last N changes across all tables)
   */
  async getRecentChanges(limit: number = 100): Promise<any[]> {
    const logs = await this.dataSource.query(
      `
      SELECT 
        id, table_name as tableName, record_id as recordId, field_name as fieldName,
        old_value as oldValue, new_value as newValue, changed_by as changedBy,
        changed_at as changedAt, source, reservation_id as reservationId,
        metadata
      FROM change_logs
      WHERE field_name <> '_row_update'
      ORDER BY changed_at DESC
      LIMIT ?
    `,
      [+limit],
    );

    return logs.map((row) => ({
      ...row,
      metadata:
        typeof row.metadata === 'string'
          ? JSON.parse(row.metadata)
          : row.metadata,
    }));
  }
}
