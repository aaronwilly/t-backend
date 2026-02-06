import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { MessageTemplate } from './entities/message-template.entity';
import {
  GetMessageTemplatesQueryDto,
  GetMessageTemplatesResponseDto,
  MessageTemplateDto,
} from './dto/message-template.dto';
import { CreateMessageTemplateDto } from './dto/create-message-template.dto';
import { UpdateMessageTemplateDto } from './dto/update-message-template.dto';

@Injectable()
export class MessageTemplatesService {
  constructor(
    @InjectRepository(MessageTemplate)
    private readonly messageTemplateRepository: Repository<MessageTemplate>,
    private readonly dataSource: DataSource,
  ) {}

  private formatTimestamp(timestamp: any): string {
    if (!timestamp) return null;

    // Now that we use DATE_FORMAT, we should always get strings
    if (typeof timestamp === 'string') {
      // If it already has 'T' and 'Z', it's already in ISO format
      if (timestamp.includes('T') && timestamp.includes('Z')) {
        return timestamp;
      }
      // If it's in MySQL format (space instead of T), convert it to UTC
      if (timestamp.includes(' ')) {
        return new Date(timestamp.replace(' ', 'T') + 'Z').toISOString();
      }
      // Otherwise, try to parse it as-is
      return new Date(timestamp).toISOString();
    }

    // Fallback for any other type (shouldn't happen now)
    return new Date(timestamp).toISOString();
  }

  async findAll(
    query: GetMessageTemplatesQueryDto,
  ): Promise<GetMessageTemplatesResponseDto> {
    const {
      page = 1,
      limit = 10,
      template_name,
      subject,
      message_type,
      search,
      sort_by = 'id',
      sort_order = 'ASC',
      buildings,
      multiunits,
    } = query;

    // Build WHERE conditions
    const whereConditions: string[] = [];
    const queryParams: any[] = [];

    if (template_name) {
      whereConditions.push('template_name = ?');
      queryParams.push(template_name);
    }

    if (subject) {
      whereConditions.push('subject = ?');
      queryParams.push(subject);
    }

    if (message_type) {
      whereConditions.push('message_type = ?');
      queryParams.push(message_type);
    }

    // Parse requested multiunits
    const requestedMultiunits: string[] = (multiunits || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    // Resolve buildings -> multiunit_ids
    const requestedBuildings: string[] = (buildings || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    let resolvedMultiunitIds: string[] = [...requestedMultiunits];
    if (requestedBuildings.length > 0) {
      const placeholders = requestedBuildings.map(() => '?').join(',');
      const muQuery = `
        SELECT DISTINCT aa.multiunit_id
        FROM apartment_attributes aa
        WHERE aa.building IN (${placeholders})
      `;
      const rows = await this.dataSource.query(muQuery, requestedBuildings);
      const fromBuildings = rows
        .map((r: any) => String(r.multiunit_id))
        .filter(Boolean);
      resolvedMultiunitIds = Array.from(
        new Set([...resolvedMultiunitIds, ...fromBuildings]),
      );
    }

    if (resolvedMultiunitIds.length > 0) {
      const muConds: string[] = [];
      for (const id of resolvedMultiunitIds) {
        muConds.push("CONCAT(',', COALESCE(multiunit_ids, ''), ',') LIKE ?");
        queryParams.push(`%,${id},%`);
      }
      whereConditions.push(`(${muConds.join(' OR ')})`);
    }

    if (search) {
      whereConditions.push(
        '(template_name LIKE ? OR subject LIKE ? OR message LIKE ?)',
      );
      queryParams.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    const whereClause =
      whereConditions.length > 0
        ? `WHERE ${whereConditions.join(' AND ')}`
        : '';

    // Validate sort fields
    const allowedSortFields = [
      'id',
      'template_name',
      'subject',
      'message_type',
      'createdAt',
      'updatedAt',
    ];
    const validSortBy = allowedSortFields.includes(sort_by) ? sort_by : 'id';
    const validSortOrder = sort_order.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
    const orderClause = `ORDER BY \`${validSortBy}\` ${validSortOrder}`;

    // Get total count
    const countQuery = `
      SELECT COUNT(*) as total
      FROM message_template
      ${whereClause}
    `;
    const countResult = await this.dataSource.query(countQuery, queryParams);
    const total = countResult[0].total;

    // Main query with pagination
    const offset = (page - 1) * limit;
    const mainQuery = `
      SELECT
        id,
        template_name,
        subject,
        message,
        send_as_sms,
        message_category,
        message_type,
        email_override,
        multiunit_ids,
        DATE_FORMAT(createdAt, '%Y-%m-%d %H:%i:%s') as createdAt,
        DATE_FORMAT(updatedAt, '%Y-%m-%d %H:%i:%s') as updatedAt
      FROM message_template
      ${whereClause}
      ${orderClause}
      LIMIT ?, ?
    `;

    try {
      const messageTemplates = await this.dataSource.query(mainQuery, [
        ...queryParams,
        Number(offset),
        Number(limit),
      ]);

      // Transform results
      const transformedMessageTemplates: MessageTemplateDto[] =
        messageTemplates.map((template) => ({
          id: template.id,
          template_name: template.template_name,
          subject: template.subject,
          message: template.message,
          send_as_sms: template.send_as_sms,
          message_category: template.message_category,
          message_type: template.message_type,
          email_override: template.email_override,
          multiunit_ids: template.multiunit_ids || null,
          createdAt: template.createdAt
            ? this.formatTimestamp(template.createdAt)
            : null,
          updatedAt: template.updatedAt
            ? this.formatTimestamp(template.updatedAt)
            : null,
        }));

      // Calculate pagination
      const totalPages = Math.ceil(total / limit);
      const hasNext = page < totalPages;
      const hasPrev = page > 1;

      return {
        data: transformedMessageTemplates,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total: Number(total),
          totalPages: Number(totalPages),
          hasNext: Boolean(hasNext),
          hasPrev: Boolean(hasPrev),
        },
      };
    } catch (error) {
      console.error('Error in findAll query:', error);
      console.error('Query:', mainQuery);
      console.error('Parameters:', [
        ...queryParams,
        Number(offset),
        Number(limit),
      ]);
      throw new BadRequestException(
        `Failed to fetch message templates: ${error.message || 'Unknown error occurred'}`,
      );
    }
  }

  async findOne(id: number): Promise<MessageTemplateDto> {
    const query = `
      SELECT
        id,
        template_name,
        subject,
        message,
        send_as_sms,
        message_category,
        message_type,
        email_override,
        multiunit_ids,
        DATE_FORMAT(createdAt, '%Y-%m-%d %H:%i:%s') as createdAt,
        DATE_FORMAT(updatedAt, '%Y-%m-%d %H:%i:%s') as updatedAt
      FROM message_template
      WHERE id = ?
    `;

    const result = await this.dataSource.query(query, [id]);

    if (!result || result.length === 0) {
      throw new NotFoundException(`Message template with ID ${id} not found`);
    }

    const template = result[0];
    return {
      id: template.id,
      template_name: template.template_name,
      subject: template.subject,
      message: template.message,
      send_as_sms: template.send_as_sms,
      message_category: template.message_category,
      message_type: template.message_type,
      email_override: template.email_override,
      multiunit_ids: template.multiunit_ids || null,
      createdAt: template.createdAt
        ? this.formatTimestamp(template.createdAt)
        : null,
      updatedAt: template.updatedAt
        ? this.formatTimestamp(template.updatedAt)
        : null,
    };
  }

  async getStats(): Promise<any> {
    const statsQuery = `
      SELECT
        COUNT(*) as total_templates,
        COUNT(CASE WHEN send_as_sms = 1 THEN 1 END) as sms_templates,
        COUNT(CASE WHEN send_as_sms = 0 THEN 1 END) as email_templates,
        COUNT(DISTINCT message_category) as unique_categories,
        COUNT(DISTINCT message_type) as unique_types,
        COUNT(DISTINCT template_name) as unique_template_names
      FROM message_template
    `;

    const result = await this.dataSource.query(statsQuery);
    return result[0];
  }

  async create(
    createMessageTemplateDto: CreateMessageTemplateDto,
  ): Promise<MessageTemplateDto> {
    try {
      // Prepare the data for insertion
      const insertData: any = {
        template_name: createMessageTemplateDto.template_name,
        subject: createMessageTemplateDto.subject,
        message: createMessageTemplateDto.message,
        send_as_sms: createMessageTemplateDto.send_as_sms,
        message_category: createMessageTemplateDto.message_category,
        message_type: createMessageTemplateDto.message_type,
        email_override: createMessageTemplateDto.email_override || false,
      };

      // Add multiunit_ids if provided
      if (
        createMessageTemplateDto.multiunit_ids !== undefined &&
        createMessageTemplateDto.multiunit_ids !== null
      ) {
        insertData.multiunit_ids = createMessageTemplateDto.multiunit_ids;
      }

      // Build the INSERT query
      const columns = Object.keys(insertData);
      const placeholders = columns.map(() => '?').join(', ');
      const values = Object.values(insertData);

      const insertQuery = `
        INSERT INTO message_template (${columns.join(', ')})
        VALUES (${placeholders})
      `;

      const result = await this.dataSource.query(insertQuery, values);
      const newId = result.insertId;

      // Return the created record
      return this.findOne(newId);
    } catch (error) {
      console.error('Create error details:', error);
      throw new BadRequestException(
        `Failed to create message template: ${error.message || 'Unknown error occurred'}`,
      );
    }
  }

  async update(
    id: number,
    updateMessageTemplateDto: UpdateMessageTemplateDto,
  ): Promise<MessageTemplateDto> {
    // First check if the message template exists
    const checkQuery = `
      SELECT id
      FROM message_template
      WHERE id = ?
    `;

    const existingTemplate = await this.dataSource.query(checkQuery, [id]);

    if (!existingTemplate || existingTemplate.length === 0) {
      throw new NotFoundException(`Message template with ID ${id} not found`);
    }

    try {
      // Build the SET clause dynamically based on provided fields
      const updateFields: string[] = [];
      const updateValues: any[] = [];

      // Check if any fields are provided
      const providedFields = Object.keys(updateMessageTemplateDto).filter(
        (key) =>
          updateMessageTemplateDto[key] !== undefined &&
          updateMessageTemplateDto[key] !== null,
      );

      if (providedFields.length === 0) {
        throw new BadRequestException(
          'No fields provided for update. Please provide at least one field to update.',
        );
      }

      Object.entries(updateMessageTemplateDto).forEach(([key, value]) => {
        // For multiunit_ids, allow null/empty string to clear the field
        if (key === 'multiunit_ids') {
          if (value !== undefined) {
            updateFields.push(`${key} = ?`);
            updateValues.push(value === '' ? null : value);
          }
        } else if (value !== undefined && value !== null) {
          updateFields.push(`${key} = ?`);
          updateValues.push(value);
        }
      });

      if (updateFields.length === 0) {
        throw new BadRequestException(
          'No valid fields provided for update after validation',
        );
      }

      // Explicitly add updatedAt to ensure it gets updated (using UTC timestamp)
      updateFields.push('updatedAt = UTC_TIMESTAMP()');

      // Add the ID at the end for the WHERE clause
      updateValues.push(id);

      const updateQuery = `
        UPDATE message_template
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
      throw new BadRequestException(
        `Failed to update message template: ${error.message || 'Unknown error occurred'}`,
      );
    }
  }

  async remove(id: number): Promise<{ message: string }> {
    try {
      // First check if the message template exists
      const checkQuery = `
        SELECT id
        FROM message_template
        WHERE id = ?
      `;

      const existingTemplate = await this.dataSource.query(checkQuery, [id]);

      if (!existingTemplate || existingTemplate.length === 0) {
        throw new NotFoundException(`Message template with ID ${id} not found`);
      }

      // Hard delete - remove the record from database
      const deleteQuery = `
        DELETE FROM message_template
        WHERE id = ?
      `;

      await this.dataSource.query(deleteQuery, [id]);

      return { message: 'Message template deleted successfully' };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      console.error('Delete error details:', error);
      throw new BadRequestException(
        `Failed to delete message template: ${error.message || 'Unknown error occurred'}`,
      );
    }
  }
}
