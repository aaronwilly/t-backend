import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateGuestClaimDto } from './dto/create-guest-claim.dto';
import { UpdateGuestClaimDto } from './dto/update-guest-claim.dto';
import { QueryGuestClaimsDto } from './dto/query-guest-claims.dto';
import { ReservationOptionDto } from './dto/reservation-option.dto';

@Injectable()
export class GuestClaimsService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async create(createGuestClaimDto: CreateGuestClaimDto): Promise<any> {
    const {
      reservation_id,
      amount,
      reason,
      attached,
      expected_date,
      status = 'Open',
    } = createGuestClaimDto;
    const now = new Date();

    const query = `
      INSERT INTO guest_claims (reservation_id, amount, reason, attached, expected_date, status, created_date)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;

    const result = await this.dataSource.query(query, [
      reservation_id,
      amount,
      reason,
      attached || null,
      expected_date || null,
      status,
      now,
    ]);

    // Get the created claim
    return this.findOne(result.insertId);
  }

  async findAll(query: QueryGuestClaimsDto) {
    const {
      page = 1,
      limit = 10,
      search,
      status,
      reservation_id,
      sort_by = 'created_date',
      sort_order = 'DESC',
      amount_min,
      amount_max,
      date_from,
      date_to,
    } = query;

    const whereConditions = [];
    const queryParams = [];

    // Apply filters
    if (search) {
      whereConditions.push('(gc.reservation_id LIKE ? OR gc.reason LIKE ?)');
      queryParams.push(`%${search}%`, `%${search}%`);
    }

    if (status) {
      whereConditions.push('gc.status = ?');
      queryParams.push(status);
    }

    if (reservation_id) {
      whereConditions.push('gc.reservation_id = ?');
      queryParams.push(reservation_id);
    }

    // Amount filters
    if (amount_min !== undefined) {
      whereConditions.push('gc.amount >= ?');
      queryParams.push(amount_min);
    }

    if (amount_max !== undefined) {
      whereConditions.push('gc.amount <= ?');
      queryParams.push(amount_max);
    }

    // Expected date filters
    if (date_from) {
      whereConditions.push('gc.expected_date >= ?');
      queryParams.push(date_from);
    }

    if (date_to) {
      whereConditions.push('gc.expected_date <= ?');
      queryParams.push(date_to);
    }

    const whereClause =
      whereConditions.length > 0
        ? 'WHERE ' + whereConditions.join(' AND ')
        : '';

    // Count query
    const countQuery = `
      SELECT COUNT(*) as total 
      FROM guest_claims gc
      LEFT JOIN perm_res pr ON gc.reservation_id = pr.reservation_id 
      ${whereClause}
    `;
    const countResult = await this.dataSource.query(countQuery, queryParams);
    const total = countResult[0].total;

    // Data query with pagination - include token from perm_res table
    const offset = (page - 1) * limit;
    const dataQuery = `
      SELECT 
        gc.*,
        pr.token,
        pr.date_created as token_created_date
      FROM guest_claims gc
      LEFT JOIN perm_res pr ON gc.reservation_id = pr.reservation_id 
      ${whereClause}
      ORDER BY gc.${sort_by} ${sort_order}
      LIMIT ${limit} OFFSET ${offset}
    `;

    const data = await this.dataSource.query(dataQuery, queryParams);
    const totalPages = Math.ceil(total / limit);

    return {
      data,
      total,
      page,
      limit,
      totalPages,
    };
  }

  async findOne(id: number): Promise<any> {
    const query = `
      SELECT 
        gc.*,
        pr.token,
        pr.date_created as token_created_date
      FROM guest_claims gc
      LEFT JOIN perm_res pr ON gc.reservation_id = pr.reservation_id 
      WHERE gc.claim_id = ?
    `;
    const result = await this.dataSource.query(query, [id]);

    if (!result || result.length === 0) {
      throw new NotFoundException(`Guest claim with ID ${id} not found`);
    }

    return result[0];
  }

  async update(
    id: number,
    updateGuestClaimDto: UpdateGuestClaimDto,
  ): Promise<any> {
    // First check if the claim exists
    await this.findOne(id);

    const updateFields = [];
    const updateValues = [];

    Object.keys(updateGuestClaimDto).forEach((key) => {
      if (updateGuestClaimDto[key] !== undefined) {
        updateFields.push(`${key} = ?`);
        updateValues.push(updateGuestClaimDto[key]);
      }
    });

    if (updateFields.length === 0) {
      return this.findOne(id);
    }

    const query = `
      UPDATE guest_claims 
      SET ${updateFields.join(', ')} 
      WHERE claim_id = ?
    `;

    await this.dataSource.query(query, [...updateValues, id]);

    return this.findOne(id);
  }

  async remove(id: number): Promise<void> {
    // First check if the claim exists
    await this.findOne(id);

    const query = 'DELETE FROM guest_claims WHERE claim_id = ?';
    await this.dataSource.query(query, [id]);
  }

  async getReservationOptions(
    search?: string,
  ): Promise<{ data: ReservationOptionDto[]; total: number }> {
    const whereConditions = ["reservation_id NOT LIKE 'BLK%'"];
    const queryParams = [];

    if (search) {
      whereConditions.push(`(
        reservation_id LIKE ? OR 
        property_id LIKE ? OR 
        name LIKE ? OR 
        sur_name LIKE ? OR
        CONCAT(COALESCE(name, ''), ' ', COALESCE(sur_name, '')) LIKE ? OR
        DATE_FORMAT(date_from, '%Y-%m-%d') LIKE ? OR
        DATE_FORMAT(date_to, '%Y-%m-%d') LIKE ?
      )`);
      const searchParam = `%${search}%`;
      queryParams.push(
        searchParam,
        searchParam,
        searchParam,
        searchParam,
        searchParam,
        searchParam,
        searchParam,
      );
    }

    const whereClause = 'WHERE ' + whereConditions.join(' AND ');

    const query = `
      SELECT 
        reservation_id as id,
        reservation_id as reservationId,
        CONCAT(COALESCE(name, ''), ' ', COALESCE(sur_name, '')) as guestName,
        property_id as propertyName,
        date_from as checkInDate,
        date_to as checkOutDate
      FROM reservations 
      ${whereClause}
      ORDER BY date_from DESC
      LIMIT 100
    `;

    const data = await this.dataSource.query(query, queryParams);

    return {
      data: data.map((row) => ({
        ...row,
        guestName: row.guestName.trim(),
        checkInDate: new Date(row.checkInDate),
        checkOutDate: new Date(row.checkOutDate),
      })),
      total: data.length,
    };
  }
}
