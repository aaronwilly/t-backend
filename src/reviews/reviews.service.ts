import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Review } from './entities/review.entity';
import {
  GetReviewsQueryDto,
  GetReviewsResponseDto,
  ReviewWithReservationDto,
  GetMonthlyRatingsQueryDto,
  MonthlyRatingsResponseDto,
  MultiunitMonthlyRatingsDto,
  MonthlyRatingDto,
} from './dto/review.dto';

@Injectable()
export class ReviewsService {
  constructor(
    @InjectRepository(Review)
    private readonly reviewRepository: Repository<Review>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Calculate ratings field based on channel name
   */
  private calculateRatings(overall: number, channelName: string): number {
    if (!overall) return null;

    return channelName === 'Booking.com' ? overall / 2 : overall;
  }

  /**
   * Build WHERE clause for negative review filtering
   */
  private buildNegativeReviewWhereClause(filter?: string): string {
    const conditions = [];

    switch (filter) {
      case 'ratings':
        conditions.push('(r.ratings IS NOT NULL AND r.ratings < 5.0)');
        break;
      case 'gpt':
        conditions.push(
          "(res.gpt_satisfaction_core_negative IS NOT NULL AND res.gpt_satisfaction_core_negative != '')",
        );
        break;
      case 'sentiment':
        conditions.push(
          '(res.gpt_sentiment IS NOT NULL AND res.gpt_sentiment < 3)',
        );
        break;
      case 'feedback':
        conditions.push(
          '(f.overall_stay IS NOT NULL AND f.overall_stay > 0 AND f.overall_stay <= 4)',
        );
        break;
      case 'all':
        // Combine all criteria with OR logic
        conditions.push('(r.ratings IS NOT NULL AND r.ratings < 5.0)');
        conditions.push(
          "(res.gpt_satisfaction_core_negative IS NOT NULL AND res.gpt_satisfaction_core_negative != '')",
        );
        conditions.push(
          '(res.gpt_sentiment IS NOT NULL AND res.gpt_sentiment < 3)',
        );
        conditions.push(
          '(f.overall_stay IS NOT NULL AND f.overall_stay > 0 AND f.overall_stay <= 4)',
        );
        break;
      default:
        return '';
    }

    return conditions.join(' OR ');
  }

  /**
   * Update ratings field for new reviews that have null ratings
   * This is used by cron jobs to process only new reviews
   */
  async updateRatingsForNewReviews(): Promise<number> {
    try {
      const query = `
        UPDATE reviews r
        LEFT JOIN reservations res ON r.reservation_id = res.reservation_id
        SET r.ratings = CASE 
          WHEN res.channel_name = 'Booking.com' THEN r.overall / 2
          ELSE r.overall
        END
        WHERE r.overall IS NOT NULL
        AND r.reservation_id IS NOT NULL
        AND r.ratings IS NULL
      `;

      const result = await this.dataSource.query(query);
      return result.affectedRows || 0;
    } catch (error) {
      throw new Error(
        `Failed to update ratings for new reviews: ${error.message}`,
      );
    }
  }

  /**
   * Update ratings field for all existing reviews
   */
  async updateRatingsForAllReviews(): Promise<number> {
    try {
      const query = `
        UPDATE reviews r
        LEFT JOIN reservations res ON r.reservation_id = res.reservation_id
        SET r.ratings = CASE 
          WHEN res.channel_name = 'Booking.com' THEN r.overall / 2
          ELSE r.overall
        END
        WHERE r.overall IS NOT NULL
        AND r.reservation_id IS NOT NULL
      `;

      const result = await this.dataSource.query(query);
      return result.affectedRows || 0;
    } catch (error) {
      throw new Error(`Failed to update ratings: ${error.message}`);
    }
  }

  async findAll(query: GetReviewsQueryDto): Promise<GetReviewsResponseDto> {
    const {
      search,
      building,
      city,
      channelName,
      multiunits,
      published,
      dateFrom,
      dateTo,
      minOverall,
      maxOverall,
      page = 1,
      limit = 10,
      sortBy = 'createdDateTime',
      sortOrder = 'DESC',
      filter,
      // Keyset pagination parameters
      lastCreatedDateTime,
      lastId,
    } = query;

    // Use raw SQL query to avoid TypeORM alias issues
    const whereConditions = [];
    const queryParams = [];

    // Build WHERE conditions
    if (search) {
      // Search in body, title, tags, and also in extracted themes and keywords from embeddings
      // Use LOWER and LIKE for case-insensitive partial matching in JSON fields
      // When filter is applied, only search in NEGATIVE themes, otherwise search all themes
      const themesPath = filter ? '$.negative' : '$';
      whereConditions.push(
        `(r.body LIKE ? OR r.title LIKE ? OR r.tags LIKE ? 
          OR LOWER(JSON_UNQUOTE(JSON_EXTRACT(fe.extracted_themes, '${themesPath}'))) LIKE ?
          OR LOWER(JSON_UNQUOTE(JSON_EXTRACT(fe.extracted_keywords, '$'))) LIKE ?)`,
      );
      const searchLower = `%${search.toLowerCase()}%`;
      queryParams.push(
        `%${search}%`,
        `%${search}%`,
        `%${search}%`,
        searchLower,
        searchLower,
      );
    }

    if (building) {
      whereConditions.push('ma.multi_building LIKE ?');
      queryParams.push(`%${building}%`);
    }

    if (city) {
      whereConditions.push('ma.city LIKE ?');
      queryParams.push(`%${city}%`);
    }

    if (channelName) {
      whereConditions.push('res.channel_name LIKE ?');
      queryParams.push(`%${channelName}%`);
    }

    if (multiunits) {
      // Convert comma-separated string to array
      const multiunitArray = multiunits
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id.length > 0);

      if (multiunitArray.length > 0) {
        const placeholders = multiunitArray.map(() => '?').join(',');
        whereConditions.push(`res.multiunit_id IN (${placeholders})`);
        queryParams.push(...multiunitArray);
      }
    }

    if (published !== undefined) {
      whereConditions.push('r.is_published = ?');
      queryParams.push(published ? 1 : 0);
    }

    if (dateFrom) {
      whereConditions.push('DATE(r.createdDateTime) >= ?');
      queryParams.push(dateFrom);
    }

    if (dateTo) {
      whereConditions.push('DATE(r.createdDateTime) <= ?');
      queryParams.push(dateTo);
    }

    if (minOverall !== undefined) {
      whereConditions.push('r.overall >= ?');
      queryParams.push(minOverall);
    }

    if (maxOverall !== undefined) {
      whereConditions.push('r.overall <= ?');
      queryParams.push(maxOverall);
    }

    // Apply negative review filter if provided
    if (filter) {
      const filterClause = this.buildNegativeReviewWhereClause(filter);
      if (filterClause) {
        whereConditions.push(`(${filterClause})`);
        // Ensure extracted_themes has at least one negative theme
      }
    }

    // Add keyset pagination conditions if provided
    if (lastCreatedDateTime && lastId) {
      if (sortOrder === 'DESC') {
        whereConditions.push(
          '(r.createdDateTime < ? OR (r.createdDateTime = ? AND r.reservation_id < ?))',
        );
      } else {
        whereConditions.push(
          '(r.createdDateTime > ? OR (r.createdDateTime = ? AND r.reservation_id > ?))',
        );
      }
      queryParams.push(lastCreatedDateTime, lastCreatedDateTime, lastId);
    }

    // Build the WHERE clause
    const whereClause =
      whereConditions.length > 0
        ? `WHERE ${whereConditions.join(' AND ')}`
        : '';

    // Apply sorting
    const validSortFields = [
      'createdDateTime',
      'LastUpdatedDateTime',
      'overall',
      'communication',
      'roomCleanliness',
      'value',
      'location',
      'facilities',
      'checkin',
      'accuracy',
    ];

    const sortField = validSortFields.includes(sortBy)
      ? sortBy
      : 'createdDateTime';
    // Always include reservation_id as tiebreaker for consistent pagination
    const orderClause = `ORDER BY r.${sortField} ${sortOrder}, r.reservation_id ${sortOrder}`;

    // Count query for pagination
    const countQuery = `
      SELECT COUNT(*) as total
      FROM reviews r
      INNER JOIN reservations res ON r.reservation_id = res.reservation_id
      INNER JOIN multiunit_attributes ma ON res.multiunit_id = ma.multiunit_id
      LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
      ${filter || search ? 'LEFT JOIN feedback_embeddings fe ON r.reservation_id = fe.reservation_id' : ''}
      ${whereClause}
    `;

    const countResult = await this.dataSource.query(countQuery, queryParams);
    const total = countResult[0].total;

    // Main query with pagination
    const useCursor = Boolean(lastCreatedDateTime && lastId);
    const limitNum = Number(limit);
    const pageNum = Number(page);
    const offsetNum = Math.max(0, (pageNum - 1) * limitNum);

    const paginationClause = useCursor ? 'LIMIT ?' : 'LIMIT ? OFFSET ?';

    const mainQuery = `
      SELECT 
        r.reservation_id,
        r.body,
        r.private_feedback,
        r.title,
        r.overall,
        r.communication,
        r.roomCleanliness,
        r.value,
        r.location,
        r.facilities,
        r.checkin,
        r.accuracy,
        r.createdDateTime,
        r.is_published,
        r.ratings,
        res.user_id,
        res.property_id,
        res.multiunit_id,
        res.channel_name,
        CONCAT(COALESCE(res.name, ''), ' ', COALESCE(res.sur_name, '')) as guest_name,
        res.email as guest_email,
        res.date_from,
        res.date_to,
        ma.multi_building as building_name,
        ma.city,
        f.additional_thoughts as private_feedback
      FROM reviews r
      INNER JOIN reservations res ON r.reservation_id = res.reservation_id
      INNER JOIN multiunit_attributes ma ON res.multiunit_id = ma.multiunit_id
      LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
      ${filter || search ? 'LEFT JOIN feedback_embeddings fe ON r.reservation_id = fe.reservation_id' : ''}
      ${whereClause}
      ${orderClause}
      ${paginationClause}
    `;

    const reviews = useCursor
      ? await this.dataSource.query(mainQuery, [...queryParams, limitNum])
      : await this.dataSource.query(mainQuery, [
          ...queryParams,
          limitNum,
          offsetNum,
        ]);

    // Transform the results
    const transformedReviews = reviews.map((review) => ({
      reservation_id: review.reservation_id,
      body: review.body,
      private_feedback: review.private_feedback,
      title: review.title,
      overall: review.overall,
      communication: review.communication,
      roomCleanliness: review.roomCleanliness,
      value: review.value,
      location: review.location,
      facilities: review.facilities,
      checkin: review.checkin,
      accuracy: review.accuracy,
      tags: review.tags,
      createdDateTime: review.createdDateTime,
      LastUpdatedDateTime: review.LastUpdatedDateTime,
      is_published: review.is_published,
      responded: review.responded,
      thread_id: review.thread_id,
      is_expired: review.is_expired,
      host_to_guest_review: review.host_to_guest_review,
      host_to_guest_review_date: review.host_to_guest_review_date,
      reservation: {
        reservation_id: review.reservation_id,
        user_id: review.user_id,
        property_id: review.property_id,
        multiunit_id: review.multiunit_id,
        channel_name: review.channel_name,
        building_name: review.building_name,
        city: review.city,
        date_from: review.date_from,
        date_to: review.date_to,
        guest_name: review.guest_name,
        guest_email: review.guest_email,
      },
    }));

    // Calculate pagination metadata
    const totalPages = Math.ceil(total / limit);
    const hasNext = page < totalPages;
    const hasPrev = page > 1;

    // Get keyset pagination info for next page
    let nextPageCursor = null;
    if (reviews.length > 0 && hasNext) {
      const lastReview = reviews[reviews.length - 1];
      nextPageCursor = {
        lastCreatedDateTime: lastReview.createdDateTime,
        lastId: lastReview.reservation_id,
      };
    }

    return {
      data: transformedReviews,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total: Number(total),
        totalPages: Number(totalPages),
        hasNext: Boolean(hasNext),
        hasPrev: Boolean(hasPrev),
        nextPageCursor,
      },
    };
  }

  async findOne(reservationId: string): Promise<ReviewWithReservationDto> {
    const query = `
      SELECT 
        r.*,
        res.user_id,
        res.property_id,
        res.multiunit_id,
        res.channel_name,
        CONCAT(COALESCE(res.name, ''), ' ', COALESCE(res.sur_name, '')) as guest_name,
        res.email as guest_email,
        res.date_from,
        res.date_to,
        ma.multi_building as building_name,
        ma.city,
        f.additional_thoughts as private_feedback
      FROM reviews r
      LEFT JOIN reservations res ON r.reservation_id = res.reservation_id
      LEFT JOIN multiunit_attributes ma ON res.multiunit_id = ma.multiunit_id
      LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
      WHERE r.reservation_id = ?
    `;

    const result = await this.dataSource.query(query, [reservationId]);

    if (!result.length) {
      throw new NotFoundException(
        `Review with reservation ID ${reservationId} not found`,
      );
    }

    const review = result[0];

    return {
      reservation_id: review.reservation_id,
      body: review.body,
      private_feedback: review.private_feedback,
      title: review.title,
      overall: review.overall,
      communication: review.communication,
      roomCleanliness: review.roomCleanliness,
      value: review.value,
      location: review.location,
      facilities: review.facilities,
      checkin: review.checkin,
      accuracy: review.accuracy,
      tags: review.tags,
      createdDateTime: review.createdDateTime,
      LastUpdatedDateTime: review.LastUpdatedDateTime,
      is_published: review.is_published,
      responded: review.responded,
      thread_id: review.thread_id,
      is_expired: review.is_expired,
      host_to_guest_review: review.host_to_guest_review,
      host_to_guest_review_date: review.host_to_guest_review_date,
      reservation: {
        reservation_id: review.reservation_id,
        user_id: review.user_id,
        property_id: review.property_id,
        multiunit_id: review.multiunit_id,
        channel_name: review.channel_name,
        building_name: review.building_name,
        city: review.city,
        date_from: review.date_from,
        date_to: review.date_to,
        guest_name: review.guest_name,
        guest_email: review.guest_email,
      },
    };
  }

  async getReviewStats(): Promise<any> {
    const query = `
      SELECT 
        COUNT(*) as total_reviews,
        COUNT(CASE WHEN is_published = 1 THEN 1 END) as published_reviews,
        COUNT(CASE WHEN responded = 1 THEN 1 END) as responded_reviews,
        AVG(overall) as avg_overall_rating,
        AVG(communication) as avg_communication_rating,
        AVG(roomCleanliness) as avg_cleanliness_rating,
        AVG(value) as avg_value_rating,
        AVG(location) as avg_location_rating,
        AVG(facilities) as avg_facilities_rating,
        AVG(checkin) as avg_checkin_rating,
        AVG(accuracy) as avg_accuracy_rating
      FROM reviews
    `;

    const result = await this.dataSource.query(query);
    return result[0];
  }

  /**
   * Get monthly ratings aggregated by multiunit
   */
  async getMonthlyRatings(
    query: GetMonthlyRatingsQueryDto,
  ): Promise<MonthlyRatingsResponseDto> {
    const {
      multiunits,
      monthFrom,
      monthTo,
      city,
      building,
      minReviews = 1,
    } = query;

    // Build WHERE conditions
    const whereConditions: string[] = ['r.overall IS NOT NULL'];
    const queryParams: any[] = [];

    // Filter by specific multiunits
    if (multiunits) {
      const multiunitArray = multiunits
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id.length > 0);
      if (multiunitArray.length > 0) {
        const placeholders = multiunitArray.map(() => '?').join(',');
        whereConditions.push(`res.multiunit_id IN (${placeholders})`);
        queryParams.push(...multiunitArray);
      }
    }

    // Filter by date range (month)
    if (monthFrom) {
      whereConditions.push('DATE_FORMAT(r.createdDateTime, "%Y-%m") >= ?');
      queryParams.push(monthFrom);
    }

    if (monthTo) {
      whereConditions.push('DATE_FORMAT(r.createdDateTime, "%Y-%m") <= ?');
      queryParams.push(monthTo);
    }

    // Filter by city
    if (city) {
      whereConditions.push('ma.city LIKE ?');
      queryParams.push(`%${city}%`);
    }

    // Filter by building
    if (building) {
      whereConditions.push('ma.multi_building LIKE ?');
      queryParams.push(`%${building}%`);
    }

    const whereClause =
      whereConditions.length > 0
        ? `WHERE ${whereConditions.join(' AND ')}`
        : '';

    // Main query to get monthly ratings aggregated by multiunit
    const mainQuery = `
      SELECT 
        res.multiunit_id,
        ma.multi_building as building_name,
        ma.city,
        DATE_FORMAT(r.createdDateTime, '%Y-%m') as month,
        AVG(r.ratings) as average_rating,
        COUNT(*) as review_count
      FROM reviews r
      INNER JOIN reservations res ON r.reservation_id = res.reservation_id
      INNER JOIN multiunit_attributes ma ON res.multiunit_id = ma.multiunit_id
      ${whereClause}
      GROUP BY res.multiunit_id, ma.multi_building, ma.city, DATE_FORMAT(r.createdDateTime, '%Y-%m')
      HAVING review_count >= ?
      ORDER BY res.multiunit_id, month
    `;

    const results = await this.dataSource.query(mainQuery, [
      ...queryParams,
      minReviews,
    ]);

    // Group results by multiunit
    const multiunitMap = new Map<string, MultiunitMonthlyRatingsDto>();

    for (const row of results) {
      const multiunitId = row.multiunit_id;

      if (!multiunitMap.has(multiunitId)) {
        multiunitMap.set(multiunitId, {
          multiunit_id: multiunitId,
          building_name: row.building_name,
          city: row.city,
          monthly_data: [],
        });
      }

      const multiunit = multiunitMap.get(multiunitId)!;
      multiunit.monthly_data.push({
        month: row.month,
        average_rating: parseFloat(Number(row.average_rating).toFixed(2)),
        review_count: Number(row.review_count),
      });
    }

    const multiunitsArray = Array.from(multiunitMap.values());

    return {
      multiunits: multiunitsArray,
      total_multiunits: multiunitsArray.length,
    };
  }
}
