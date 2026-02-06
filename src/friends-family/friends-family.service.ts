import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  FriendsFamilyReservation,
  FriendsFamilyReservationFilters,
  UpdateFriendsFamilyAmountDto,
} from './dto/friends-family-reservation.dto';

@Injectable()
export class FriendsFamilyService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  async getFriendsFamilyReservations(
    filters: FriendsFamilyReservationFilters = {},
  ): Promise<{
    data: FriendsFamilyReservation[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = filters.page || 1;
    const limit = filters.limit || 10;
    const offset = (page - 1) * limit;

    // Build the base query
    const whereConditions = ['u.is_friends_family = 1'];
    const queryParams: any[] = [];

    // Only apply date filters if they are provided
    if (filters.checkOutDateFrom) {
      whereConditions.push('r.date_to >= ?');
      queryParams.push(filters.checkOutDateFrom);
    }

    if (filters.checkOutDateTo) {
      whereConditions.push('r.date_to <= ?');
      queryParams.push(filters.checkOutDateTo);
    }

    // Add sent friends family amount filter
    // Default behavior: show all amounts (including 0s)
    // -1: show only amounts > 0
    // 0: show only amounts = 0
    // any other number: show only that exact amount
    if (filters.sentFriendsFamilyAmount !== undefined) {
      if (filters.sentFriendsFamilyAmount === -1) {
        // -1 means filter for amounts greater than 0
        whereConditions.push('r.sent_friends_family_amount > 0');
      } else {
        // Filter for exact amount (including 0)
        whereConditions.push('r.sent_friends_family_amount = ?');
        queryParams.push(String(filters.sentFriendsFamilyAmount));
      }
    }
    // If sentFriendsFamilyAmount is undefined, show all amounts (no filter applied)

    // Add feedback filter if specified
    if (filters.hasFeedback !== undefined) {
      if (filters.hasFeedback === true) {
        whereConditions.push('rv.is_published = 1');
      } else if (filters.hasFeedback === false) {
        whereConditions.push(
          '(rv.is_published IS NULL OR rv.is_published != 1)',
        );
      }
      // If hasFeedback is undefined, no filter is applied (show all)
    }

    // Add search filter if specified
    if (filters.search && filters.search.trim()) {
      const searchTerm = `%${filters.search.trim()}%`;
      whereConditions.push(
        `(CONCAT(r.name, ' ', r.sur_name) LIKE ? OR ma.listing_name LIKE ? OR r.reservation_id LIKE ?)`,
      );
      queryParams.push(searchTerm, searchTerm, searchTerm);
    }

    // Add status filter if specified
    if (filters.showOnly && filters.showOnly.trim()) {
      const showOnlyArray = filters.showOnly.split(',').map((s) => s.trim());
      if (showOnlyArray.length > 0) {
        const showOnlyConditions: string[] = [];
        for (const filter of showOnlyArray) {
          console.log(filter);
          switch (filter) {
            case 'active':
              showOnlyConditions.push(`r.reservation_status = 'active'`);
              break;
            case 'cancelled':
              showOnlyConditions.push(`r.reservation_status = 'cancelled'`);
              break;
            case 'inquiry':
              showOnlyConditions.push(`r.reservation_status IN ('inquiry')`);
            case 'request':
              showOnlyConditions.push(`r.reservation_status IN ('request')`);
              break;
            case 'current_reservations':
              showOnlyConditions.push(
                `r.date_from <= CURDATE() AND r.date_to >= CURDATE()`,
              );
              break;
            case 'current_or_future':
              showOnlyConditions.push(`r.date_to >= CURDATE()`);
              break;
            case 'vacant':
              showOnlyConditions.push(`r.reservation_status = 'vacant'`);
              break;
            case 'checkins':
              showOnlyConditions.push(`r.date_from = CURDATE()`);
              break;
            case 'checkouts':
              showOnlyConditions.push(`r.date_to = CURDATE()`);
              break;
            case 'block_reservations':
              showOnlyConditions.push(`r.reservation_id LIKE 'BLK%'`);
              break;
          }
        }
        if (showOnlyConditions.length > 0) {
          whereConditions.push(`(${showOnlyConditions.join(' AND ')})`);
        }
      }
    }

    const whereClause = whereConditions.join(' AND ');

    // Query for data with pagination
    const dataQuery = `
      SELECT 
        r.reservation_id,
        r.client_price as clientPrice,
        CONCAT(r.name, ' ', r.sur_name) as guestName,
        ma.listing_name as listingName,
        r.client_price as clientPrice,
        r.date_from as checkInDate,
        r.date_to as checkOutDate,
        r.length_of_stay as los,
        r.channel_name as channelName,
        r.reservation_status as status,
        r.sent_friends_family_amount as sentFriendsFamilyAmount,
        CASE WHEN rv.is_published = 1 THEN rv.createdDateTime ELSE NULL END as reviewSubmissionDate,
        r.user_id as userId,
        u.is_friends_family as isFriendsFamily,
        r.date_inquiry_created as createdAt,
        r.last_mod as updatedAt,
        b.building_name
      FROM reservations r
      INNER JOIN users u ON r.user_id = u.user_id
      INNER JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id
      LEFT JOIN buildings b ON b.building_name = ma.multi_building
      LEFT JOIN reviews rv ON r.reservation_id = rv.reservation_id
      WHERE ${whereClause}
      ORDER BY r.date_to DESC
      LIMIT ? OFFSET ?
    `;
    // Query for total count
    const countQuery = `
      SELECT COUNT(*) as total
      FROM reservations r
      INNER JOIN users u ON r.user_id = u.user_id
      INNER JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id
      LEFT JOIN buildings b ON b.building_name = ma.multi_building
      LEFT JOIN reviews rv ON r.reservation_id = rv.reservation_id
      WHERE ${whereClause}
    `;

    try {
      // Execute both queries
      const [dataResult, countResult] = await Promise.all([
        this.dataSource.query(dataQuery, [...queryParams, limit, offset]),
        this.dataSource.query(countQuery, queryParams),
      ]);

      const total = countResult[0]?.total || 0;

      // Transform the data to match our DTO
      const data: FriendsFamilyReservation[] = dataResult.map((row: any) => ({
        reservationId: row.reservation_id,
        guestName: row.guestName,
        clientPrice: row.clientPrice,
        channelName: row.channelName,
        listingName: row.listingName,
        checkInDate: row.checkInDate,
        checkOutDate: row.checkOutDate,
        los: row.los,
        status: row.status,
        sentFriendsFamilyAmount: parseFloat(row.sentFriendsFamilyAmount) || 0,
        reviewSubmissionDate: row.reviewSubmissionDate,
        userId: row.userId,
        isFriendsFamily: Boolean(row.isFriendsFamily),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }));

      return {
        data,
        total,
        page,
        limit,
      };
    } catch (error) {
      console.error('Error fetching friends family reservations:', error);
      throw new Error('Failed to fetch friends family reservations');
    }
  }

  async updateFriendsFamilyAmount(
    updateDto: UpdateFriendsFamilyAmountDto,
  ): Promise<FriendsFamilyReservation> {
    const { reservationId, amount } = updateDto;

    try {
      // First, check if the reservation exists and is a friends/family reservation
      const checkQuery = `
        SELECT 
          r.reservation_id,
          CONCAT(r.name, ' ', r.sur_name) as guestName,
          ma.listing_name as listingName,
          r.date_from as checkInDate,
          r.date_to as checkOutDate,
          r.length_of_stay as los,
          r.reservation_status,
          r.sent_friends_family_amount as sentFriendsFamilyAmount,
          CASE WHEN rv.is_published = 1 THEN rv.createdDateTime ELSE NULL END as feedbackSubmissionDate,
          r.user_id as userId,
          u.is_friends_family as isFriendsFamily,
          r.date_inquiry_created as createdAt,
          r.last_mod as updatedAt
        FROM reservations r
        INNER JOIN users u ON r.user_id = u.user_id
        LEFT JOIN reviews rv ON r.reservation_id = rv.reservation_id
        INNER JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id
        WHERE r.reservation_id = ? AND u.is_friends_family = 1
      `;

      const existingReservation = await this.dataSource.query(checkQuery, [
        reservationId,
      ]);

      if (!existingReservation || existingReservation.length === 0) {
        throw new Error(
          `Friends/Family reservation with ID ${reservationId} not found`,
        );
      }

      // Update the sent_friends_family_amount
      const updateQuery = `
        UPDATE reservations 
        SET sent_friends_family_amount = ?, last_mod = NOW()
        WHERE reservation_id = ?
      `;

      await this.dataSource.query(updateQuery, [amount, reservationId]);
      // Fetch the updated reservation
      const updatedReservation = await this.dataSource.query(checkQuery, [
        reservationId,
      ]);
      const row = updatedReservation[0];
      return {
        reservationId: row.reservation_id,
        guestName: row.guestName,
        listingName: row.listingName,
        checkInDate: row.checkInDate,
        checkOutDate: row.checkOutDate,
        los: row.los,
        reservationStatus: row.reservation_status || 'active', // Default to 'active' if not available
        sentFriendsFamilyAmount: +amount || 0,
        feedbackSubmissionDate: row.feedbackSubmissionDate,
        userId: row.userId,
        isFriendsFamily: Boolean(row.isFriendsFamily),
        createdAt: row.createdAt,
        updatedAt: new Date().toISOString(), // Use current timestamp for updatedAt
      };
    } catch (error) {
      console.error('Error updating friends family amount:', error);
      throw new Error(
        `Failed to update friends family amount: ${error.message}`,
      );
    }
  }
}
