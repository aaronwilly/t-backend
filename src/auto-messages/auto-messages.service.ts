import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { AutoMessageBackup } from './entities/auto-message-backup.entity';
import {
  GetAutoMessagesQueryDto,
  GetAutoMessagesResponseDto,
  AutoMessageBackupDto,
} from './dto/auto-message-backup.dto';
import { CreateAutoMessagesDto } from './dto/create-auto-messages.dto';
import { UpdateAutoMessagesDto } from './dto/update-auto-messages.dto';

@Injectable()
export class AutoMessagesService {
  constructor(
    @InjectRepository(AutoMessageBackup)
    private readonly autoMessageRepository: Repository<AutoMessageBackup>,
    private readonly dataSource: DataSource,
  ) {}

  async create(
    createAutoMessagesDto: CreateAutoMessagesDto,
  ): Promise<AutoMessageBackupDto> {
    try {
      // Normalize channels: default to 'all' if empty/whitespace/falsy
      const channels = (createAutoMessagesDto.channels ?? 'all')
        .toString()
        .trim();
      const normalizedChannels = channels.length === 0 ? 'all' : channels;

      // Prepare the data for insertion
      const insertData: any = {
        pivot_point: createAutoMessagesDto.pivot_point,
        time_from_pivot: createAutoMessagesDto.time_from_pivot,
        time_unit: createAutoMessagesDto.time_unit,
        channels: normalizedChannels,
        subject: createAutoMessagesDto.subject,
        template_id: createAutoMessagesDto.template_id,
        multiunit_id: createAutoMessagesDto.multiunit_id,
        status: createAutoMessagesDto.status,
        building: createAutoMessagesDto.building,
        template_name: createAutoMessagesDto.template_name,
        required_status: createAutoMessagesDto.required_status,
        include_past_pivot_time: Boolean(
          createAutoMessagesDto.include_past_pivot_time,
        ),
      };

      // Convert expiration string to Date only if provided
      if (
        createAutoMessagesDto.expiration !== null &&
        createAutoMessagesDto.expiration !== undefined &&
        createAutoMessagesDto.expiration !== ''
      ) {
        insertData.expiration = new Date(createAutoMessagesDto.expiration);
      } else {
        insertData.expiration = null;
      }

      // Handle conditions field
      if (createAutoMessagesDto.conditions !== undefined) {
        if (createAutoMessagesDto.conditions === null) {
          insertData['conditions'] = null;
        } else if (typeof createAutoMessagesDto.conditions === 'object') {
          insertData['conditions'] = JSON.stringify(
            createAutoMessagesDto.conditions,
          );
        } else {
          insertData['conditions'] = createAutoMessagesDto.conditions;
        }
      }

      // Build the INSERT query
      const columns = Object.keys(insertData);
      const placeholders = columns.map(() => '?').join(', ');
      const values = Object.values(insertData);

      const insertQuery = `
        INSERT INTO auto_messages_backup (${columns.join(', ')})
        VALUES (${placeholders})
      `;

      const result = await this.dataSource.query(insertQuery, values);
      const newId = result.insertId;

      // Return the created record
      return this.findOne(newId);
    } catch (error) {
      console.error('Create error details:', error);
      throw new BadRequestException(
        `Failed to create auto message: ${error.message || 'Unknown error occurred'}`,
      );
    }
  }

  async findAll(
    query: GetAutoMessagesQueryDto,
  ): Promise<GetAutoMessagesResponseDto> {
    const {
      page = 1,
      limit = 10,
      pivot_point,
      template_name,
      channels,
      multiunit_id,
      search,
      sort_by = 'id',
      sort_order = 'ASC',
    } = query;

    // Build WHERE conditions
    const whereConditions: string[] = [];
    const queryParams: any[] = [];

    if (pivot_point) {
      whereConditions.push('pivot_point = ?');
      queryParams.push(pivot_point);
    }

    if (template_name) {
      whereConditions.push('template_name = ?');
      queryParams.push(template_name);
    }

    if (channels) {
      whereConditions.push('channels LIKE ?');
      queryParams.push(`%${channels}%`);
    }

    if (multiunit_id) {
      whereConditions.push('multiunit_id LIKE ?');
      queryParams.push(`%${multiunit_id}%`);
    }

    if (search) {
      whereConditions.push('(subject LIKE ? OR template_name LIKE ?)');
      queryParams.push(`%${search}%`, `%${search}%`);
    }

    const whereClause =
      whereConditions.length > 0
        ? `WHERE ${whereConditions.join(' AND ')}`
        : '';

    // Validate sort fields
    const allowedSortFields = [
      'id',
      'pivot_point',
      'template_name',
      'expiration',
    ];
    const validSortBy = allowedSortFields.includes(sort_by) ? sort_by : 'id';
    const validSortOrder = sort_order.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
    const orderClause = `ORDER BY ${validSortBy} ${validSortOrder}`;

    // Get total count
    const countQuery = `
      SELECT COUNT(*) as total
      FROM auto_messages_backup
      ${whereClause}
    `;
    const countResult = await this.dataSource.query(countQuery, queryParams);
    const total = countResult[0].total;

    // Main query with pagination
    const offset = (page - 1) * limit;
    const mainQuery = `
      SELECT
        id,
        pivot_point,
        time_from_pivot,
        time_unit,
        channels,
        subject,
        template_id,
        multiunit_id,
        status,
        conditions,
        expiration,
        building,
        template_name,
          required_status,
          include_past_pivot_time
      FROM auto_messages_backup
      ${whereClause}
      ${orderClause}
      LIMIT ?, ?
    `;

    const autoMessages = await this.dataSource.query(mainQuery, [
      ...queryParams,
      Number(offset),
      Number(limit),
    ]);

    // Transform results
    const transformedAutoMessages: AutoMessageBackupDto[] = autoMessages.map(
      (message) => ({
        id: message.id,
        pivot_point: message.pivot_point,
        time_from_pivot: message.time_from_pivot,
        time_unit: message.time_unit,
        channels: message.channels,
        subject: message.subject,
        template_id: message.template_id,
        multiunit_id: message.multiunit_id,
        status: message.status,
        conditions: message.conditions,
        expiration: message.expiration,
        building: message.building,
        template_name: message.template_name,
        required_status: message.required_status,
        include_past_pivot_time: Boolean(message.include_past_pivot_time),
      }),
    );

    // Calculate pagination
    const totalPages = Math.ceil(total / limit);
    const hasNext = page < totalPages;
    const hasPrev = page > 1;

    return {
      data: transformedAutoMessages,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total: Number(total),
        totalPages: Number(totalPages),
        hasNext: Boolean(hasNext),
        hasPrev: Boolean(hasPrev),
      },
    };
  }

  async findOne(id: number): Promise<AutoMessageBackupDto> {
    const query = `
      SELECT
        id,
        pivot_point,
        time_from_pivot,
        time_unit,
        channels,
        subject,
        template_id,
        multiunit_id,
        status,
        conditions,
        expiration,
        building,
        template_name,
          required_status,
          include_past_pivot_time
      FROM auto_messages_backup
      WHERE id = ?
    `;

    const result = await this.dataSource.query(query, [id]);

    if (!result || result.length === 0) {
      throw new NotFoundException(`Auto message with ID ${id} not found`);
    }

    const message = result[0];
    return {
      id: message.id,
      pivot_point: message.pivot_point,
      time_from_pivot: message.time_from_pivot,
      time_unit: message.time_unit,
      channels: message.channels,
      subject: message.subject,
      template_id: message.template_id,
      multiunit_id: message.multiunit_id,
      status: message.status,
      conditions: message.conditions,
      expiration: message.expiration,
      building: message.building,
      template_name: message.template_name,
      required_status: message.required_status,
      include_past_pivot_time: Boolean(message.include_past_pivot_time),
    };
  }

  async update(
    id: number,
    updateAutoMessagesDto: UpdateAutoMessagesDto,
  ): Promise<AutoMessageBackupDto> {
    // First check if the auto message exists
    const checkQuery = `
      SELECT id 
      FROM auto_messages_backup 
      WHERE id = ?
    `;

    const existingMessage = await this.dataSource.query(checkQuery, [id]);

    if (!existingMessage || existingMessage.length === 0) {
      throw new NotFoundException(`Auto message with ID ${id} not found`);
    }

    try {
      // Build the SET clause dynamically based on provided fields
      const updateFields: string[] = [];
      const updateValues: any[] = [];

      // Check if any fields are provided
      const providedFields = Object.keys(updateAutoMessagesDto).filter(
        (key) =>
          updateAutoMessagesDto[key] !== undefined &&
          updateAutoMessagesDto[key] !== null,
      );

      if (providedFields.length === 0) {
        throw new BadRequestException(
          'No fields provided for update. Please provide at least one field to update.',
        );
      }

      Object.entries(updateAutoMessagesDto).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          if (key === 'expiration' && typeof value === 'string') {
            // Validate date format for expiration
            const date = new Date(value);
            if (isNaN(date.getTime())) {
              throw new BadRequestException(
                `Invalid date format for 'expiration' field. Please use ISO date format (e.g., '2024-12-31' or '2024-12-31T23:59:59.000Z')`,
              );
            }
            updateFields.push(`${key} = ?`);
            updateValues.push(date);
          } else if (key === 'template_id' && typeof value === 'string') {
            // Handle template_id conversion
            const numValue = parseInt(value);
            if (isNaN(numValue)) {
              throw new BadRequestException(
                `Invalid number format for 'template_id' field. Please provide a valid number.`,
              );
            }
            updateFields.push(`${key} = ?`);
            updateValues.push(numValue);
          } else if (key === 'time_from_pivot') {
            // Handle time_from_pivot - VARCHAR field, accepts string or converts object to string
            if (typeof value === 'string') {
              // Store the string as-is for VARCHAR field
              updateFields.push(`${key} = ?`);
              updateValues.push(value);
            } else if (typeof value === 'object' && value !== null) {
              // Convert object to string representation for VARCHAR storage
              const stringValue = JSON.stringify(value);
              updateFields.push(`${key} = ?`);
              updateValues.push(stringValue);
            } else {
              throw new BadRequestException(
                `Invalid type for 'time_from_pivot' field. Please provide a string or object.`,
              );
            }
          } else if (key === 'conditions') {
            // Handle JSON conditions - can be null, empty object, or array
            if (value === null || value === undefined) {
              updateFields.push(`${key} = ?`);
              updateValues.push(null);
            } else if (typeof value === 'string') {
              try {
                const jsonValue = JSON.parse(value);
                updateFields.push(`${key} = ?`);
                updateValues.push(JSON.stringify(jsonValue));
              } catch (jsonError) {
                throw new BadRequestException(
                  `Invalid JSON format for 'conditions' field. Please provide valid JSON, null, or leave empty.`,
                );
              }
            } else if (typeof value === 'object') {
              // If it's already an object (array or object), stringify it
              updateFields.push(`${key} = ?`);
              updateValues.push(JSON.stringify(value));
            } else {
              throw new BadRequestException(
                `Invalid type for 'conditions' field. Please provide valid JSON, null, or leave empty.`,
              );
            }
          } else if (key === 'channels') {
            // Normalize channels to 'all' if provided empty/whitespace
            const v = String(value).trim();
            updateFields.push(`${key} = ?`);
            updateValues.push(v.length === 0 ? 'all' : v);
          } else if (key === 'include_past_pivot_time') {
            const boolValue =
              typeof value === 'boolean'
                ? value
                : ['true', '1', 'yes', 'y'].includes(
                    String(value).toLowerCase(),
                  );
            updateFields.push(`${key} = ?`);
            updateValues.push(boolValue);
          } else {
            // For other string fields, ensure they are strings
            if (typeof value === 'object') {
              updateFields.push(`${key} = ?`);
              updateValues.push(JSON.stringify(value));
            } else {
              updateFields.push(`${key} = ?`);
              updateValues.push(value);
            }
          }
        }
      });

      if (updateFields.length === 0) {
        throw new BadRequestException(
          'No valid fields provided for update after validation',
        );
      }

      // Add the ID at the end for the WHERE clause
      updateValues.push(id);

      const updateQuery = `
        UPDATE auto_messages_backup 
        SET ${updateFields.join(', ')} 
        WHERE id = ?
      `;

      await this.dataSource.query(updateQuery, updateValues);

      // Return the updated record
      return this.findOne(id);
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      // Log the actual error for debugging
      console.error('Update error details:', error);
      console.error(
        'Request body:',
        JSON.stringify(updateAutoMessagesDto, null, 2),
      );
      throw new BadRequestException(
        `Failed to update auto message: ${error.message || 'Unknown error occurred'}`,
      );
    }
  }

  async remove(id: number): Promise<{ message: string }> {
    // First check if the auto message exists
    const checkQuery = `
      SELECT id 
      FROM auto_messages_backup 
      WHERE id = ?
    `;

    const existingMessage = await this.dataSource.query(checkQuery, [id]);

    if (!existingMessage || existingMessage.length === 0) {
      throw new NotFoundException(`Auto message with ID ${id} not found`);
    }

    // Hard delete - remove the record from database
    const deleteQuery = `
      DELETE FROM auto_messages_backup 
      WHERE id = ?
    `;

    await this.dataSource.query(deleteQuery, [id]);

    return { message: 'Auto message removed successfully' };
  }

  async getStats(): Promise<any> {
    const statsQuery = `
      SELECT
        COUNT(*) as total_messages,
        COUNT(CASE WHEN status = 'active' THEN 1 END) as active_messages,
        COUNT(CASE WHEN status = 'inactive' THEN 1 END) as inactive_messages,
        COUNT(CASE WHEN expiration >= CURDATE() THEN 1 END) as non_expired_messages,
        COUNT(CASE WHEN expiration < CURDATE() THEN 1 END) as expired_messages,
        COUNT(DISTINCT pivot_point) as unique_pivot_points,
        COUNT(DISTINCT building) as unique_buildings,
        COUNT(DISTINCT template_name) as unique_templates
      FROM auto_messages_backup
    `;

    const result = await this.dataSource.query(statsQuery);
    return result[0];
  }
}
