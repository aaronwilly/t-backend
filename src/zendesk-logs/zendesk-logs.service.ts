import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  GetLogsQueryDto,
  CreateLogDto,
  UpdateLogDto,
  LogResponseDto,
  PaginatedLogsResponseDto,
  DropdownOptionsDto,
  DateFilterType,
} from './dto/logs.dto';

@Injectable()
export class ZendeskLogsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getLogs(query: GetLogsQueryDto): Promise<PaginatedLogsResponseDto> {
    const {
      log_type,
      key_type,
      date_from,
      date_to,
      data_search,
      key_search,
      date_filter,
      page = 1,
      limit = 20,
    } = query;

    const whereConditions = [];
    const params = [];

    // Handle date filtering
    if (date_filter && date_filter !== DateFilterType.CUSTOM) {
      const { startDate, endDate } = this.getDateRange(date_filter);
      whereConditions.push('l.date >= ? AND l.date <= ?');
      params.push(startDate, endDate);
    } else if (date_from || date_to) {
      if (date_from) {
        whereConditions.push('l.date >= ?');
        params.push(`${date_from} 00:00:00`);
      }
      if (date_to) {
        whereConditions.push('l.date <= ?');
        params.push(`${date_to} 23:59:59`);
      }
    }

    // Handle other filters
    if (log_type) {
      whereConditions.push('l.log_type = ?');
      params.push(log_type);
    }

    if (key_type) {
      whereConditions.push('l.key_type = ?');
      params.push(key_type);
    }

    if (data_search) {
      whereConditions.push('l.data LIKE ?');
      params.push(`%${data_search}%`);
    }

    if (key_search) {
      whereConditions.push('l.key LIKE ?');
      params.push(`%${key_search}%`);
    }

    const whereClause =
      whereConditions.length > 0
        ? `WHERE ${whereConditions.join(' AND ')}`
        : '';

    // Get total count
    const countQuery = `
      SELECT COUNT(*) as total
      FROM logs l
      ${whereClause}
    `;
    const countResult = await this.dataSource.query(countQuery, params);
    const total = countResult[0].total;

    // Calculate pagination
    const offset = (page - 1) * limit;
    const totalPages = Math.ceil(total / limit);

    // Get paginated data
    const dataQuery = `
      SELECT 
        l.id,
        l.key_type,
        l.\`key\`,
        l.log_type,
        l.data,
        l.date
      FROM logs l
      ${whereClause}
      ORDER BY l.date DESC
      LIMIT ? OFFSET ?
    `;
    const dataParams = [
      ...params,
      parseInt(limit.toString()),
      parseInt(offset.toString()),
    ];
    const logs = await this.dataSource.query(dataQuery, dataParams);

    // Parse JSON data if it's a string
    const processedLogs = logs.map((log) => ({
      ...log,
      data:
        typeof log.data === 'string' ? this.tryParseJSON(log.data) : log.data,
    }));

    return {
      data: processedLogs,
      total,
      page,
      limit,
      totalPages,
    };
  }

  async getLogById(id: number): Promise<LogResponseDto | null> {
    const query = `
      SELECT 
        l.id,
        l.key_type,
        l.\`key\`,
        l.log_type,
        l.data,
        l.date
      FROM logs l
      WHERE l.id = ?
    `;

    const result = await this.dataSource.query(query, [id]);

    if (result.length === 0) {
      return null;
    }

    const log = result[0];
    return {
      ...log,
      data:
        typeof log.data === 'string' ? this.tryParseJSON(log.data) : log.data,
    };
  }

  async createLog(createLogDto: CreateLogDto): Promise<LogResponseDto> {
    const { key_type, key, log_type, data } = createLogDto;

    const dataString = typeof data === 'string' ? data : JSON.stringify(data);

    const query = `
      INSERT INTO logs (key_type, \`key\`, log_type, data, date)
      VALUES (?, ?, ?, ?, NOW())
    `;
    const result = await this.dataSource.query(query, [
      key_type,
      key,
      log_type,
      dataString,
    ]);

    const insertId = result.insertId;
    return this.getLogById(insertId);
  }

  async updateLog(
    id: number,
    updateLogDto: UpdateLogDto,
  ): Promise<LogResponseDto | null> {
    const existingLog = await this.getLogById(id);
    if (!existingLog) {
      return null;
    }

    const updateFields = [];
    const params = [];

    if (updateLogDto.key_type !== undefined) {
      updateFields.push('key_type = ?');
      params.push(updateLogDto.key_type);
    }

    if (updateLogDto.key !== undefined) {
      updateFields.push('\`key\` = ?');
      params.push(updateLogDto.key);
    }

    if (updateLogDto.log_type !== undefined) {
      updateFields.push('log_type = ?');
      params.push(updateLogDto.log_type);
    }

    if (updateLogDto.data !== undefined) {
      updateFields.push('data = ?');
      const dataString =
        typeof updateLogDto.data === 'string'
          ? updateLogDto.data
          : JSON.stringify(updateLogDto.data);
      params.push(dataString);
    }

    if (updateFields.length === 0) {
      return existingLog;
    }

    params.push(id);

    const query = `
      UPDATE logs 
      SET ${updateFields.join(', ')}
      WHERE id = ?
    `;

    await this.dataSource.query(query, params);
    return this.getLogById(id);
  }

  async deleteLog(id: number): Promise<boolean> {
    const query = 'DELETE FROM logs WHERE id = ?';
    const result = await this.dataSource.query(query, [id]);
    return result.affectedRows > 0;
  }

  async getDropdownOptions(): Promise<DropdownOptionsDto> {
    const logTypesQuery = `
      SELECT DISTINCT log_type 
      FROM logs 
      WHERE log_type IS NOT NULL 
      ORDER BY log_type
    `;

    const keyTypesQuery = `
      SELECT DISTINCT key_type 
      FROM logs 
      WHERE key_type IS NOT NULL 
      ORDER BY key_type
    `;

    const [logTypesResult, keyTypesResult] = await Promise.all([
      this.dataSource.query(logTypesQuery),
      this.dataSource.query(keyTypesQuery),
    ]);

    return {
      log_types: logTypesResult.map((row) => row.log_type),
      key_types: keyTypesResult.map((row) => row.key_type),
    };
  }

  private getDateRange(dateFilter: DateFilterType): {
    startDate: string;
    endDate: string;
  } {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    let startDate: Date;
    const endDate: Date = new Date(today.getTime() + 24 * 60 * 60 * 1000 - 1); // End of today

    switch (dateFilter) {
      case DateFilterType.TODAY:
        startDate = today;
        break;
      case DateFilterType.LAST_7_DAYS:
        startDate = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case DateFilterType.LAST_30_DAYS:
        startDate = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      default:
        startDate = today;
    }

    return {
      startDate: startDate.toISOString().slice(0, 19).replace('T', ' '),
      endDate: endDate.toISOString().slice(0, 19).replace('T', ' '),
    };
  }

  private tryParseJSON(jsonString: string): any {
    try {
      return JSON.parse(jsonString);
    } catch (error) {
      return jsonString;
    }
  }
}
