import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateAiInstructionDto } from './dto/create-ai-instruction.dto';
import { UpdateAiInstructionDto } from './dto/update-ai-instruction.dto';
import { AiInstructionResponseDto } from './dto/ai-instruction-response.dto';

@Injectable()
export class AiInstructionService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private mapToResponseDto(row: any): AiInstructionResponseDto {
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      instruction: row.instruction,
      type: row.type,
      priority: row.priority,
      status: row.status,
      scope: row.scope,
      city: row.city,
      conditions: row.conditions,
      metadata: row.metadata
        ? typeof row.metadata === 'string'
          ? JSON.parse(row.metadata)
          : row.metadata
        : undefined,
      created_by: row.created_by,
      updated_by: row.updated_by,
      notes: row.notes,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  async create(
    createDto: CreateAiInstructionDto,
  ): Promise<AiInstructionResponseDto> {
    const query = `
      INSERT INTO ai_instructions
        (title, instruction, type, priority, status, scope, city, conditions, metadata, created_by, updated_by, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const result = await this.dataSource.query(query, [
      createDto.title,
      createDto.instruction,
      createDto.type,
      createDto.priority || 'medium',
      createDto.status || 'active',
      createDto.scope || 'global',
      createDto.city || null,
      createDto.conditions || null,
      createDto.metadata ? JSON.stringify(createDto.metadata) : null,
      createDto.created_by,
      createDto.updated_by || null,
      createDto.notes || null,
    ]);
    const id = result.insertId || (result[0] && result[0].id);
    return this.findOne(id);
  }

  async findAll(): Promise<AiInstructionResponseDto[]> {
    const query = 'SELECT * FROM ai_instructions ORDER BY created_at DESC';
    const rows = await this.dataSource.query(query);
    return rows.map(this.mapToResponseDto);
  }

  async findOne(id: number): Promise<AiInstructionResponseDto> {
    const query = 'SELECT * FROM ai_instructions WHERE id = ?';
    const rows = await this.dataSource.query(query, [id]);
    if (!rows.length) {
      throw new NotFoundException(`AI Instruction with ID ${id} not found`);
    }
    return this.mapToResponseDto(rows[0]);
  }

  async update(
    id: number,
    updateDto: UpdateAiInstructionDto,
  ): Promise<AiInstructionResponseDto> {
    await this.findOne(id);
    const query = `
      UPDATE ai_instructions SET
        title = ?,
        instruction = ?,
        type = ?,
        priority = ?,
        status = ?,
        scope = ?,
        city = ?,
        conditions = ?,
        metadata = ?,
        updated_by = ?,
        notes = ?
      WHERE id = ?
    `;
    await this.dataSource.query(query, [
      updateDto.title,
      updateDto.instruction,
      updateDto.type,
      updateDto.priority || 'medium',
      updateDto.status || 'active',
      updateDto.scope || 'global',
      updateDto.city || null,
      updateDto.conditions || null,
      updateDto.metadata ? JSON.stringify(updateDto.metadata) : null,
      updateDto.updated_by || null,
      updateDto.notes || null,
      id,
    ]);
    return this.findOne(id);
  }

  async remove(id: number): Promise<void> {
    await this.findOne(id);
    const query = 'DELETE FROM ai_instructions WHERE id = ?';
    await this.dataSource.query(query, [id]);
  }

  /**
   * Get the active global cleaner instructions (or city-specific if city provided)
   */
  async getActiveCleanerInstructions(
    scope: 'global' | 'city_specific' = 'global',
    city?: string,
  ): Promise<string | null> {
    let query = `SELECT instruction FROM ai_instructions WHERE type = ? AND status = 'active' AND scope = ?`;
    const params: any[] = ['cleaner_instructions', scope];
    if (scope === 'city_specific' && city) {
      query += ' AND city = ?';
      params.push(city);
    }
    query += ' ORDER BY created_at DESC LIMIT 1';
    const rows = await this.dataSource.query(query, params);
    if (rows.length > 0) {
      return rows[0].instruction;
    }
    return null;
  }
}
