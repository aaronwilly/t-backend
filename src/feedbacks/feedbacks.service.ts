import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Feedback } from './entities/feedback.entity';
import {
  GetFeedbacksQueryDto,
  GetFeedbacksResponseDto,
  FeedbackDto,
} from './dto/feedback.dto';

@Injectable()
export class FeedbacksService {
  constructor(
    @InjectRepository(Feedback)
    private readonly feedbackRepository: Repository<Feedback>,
    private readonly dataSource: DataSource,
  ) {}

  async findAll(query: GetFeedbacksQueryDto): Promise<GetFeedbacksResponseDto> {
    const {
      page = 1,
      limit = 10,
      reservation_id,
      overall_stay,
      checkin,
      mattress,
      cleanliness,
      search,
      sortBy = 'submission_date',
      sortOrder = 'DESC',
    } = query;

    // Build WHERE conditions
    const whereConditions = [];
    const queryParams = [];

    if (reservation_id) {
      whereConditions.push('f.reservation_id = ?');
      queryParams.push(reservation_id);
    }

    if (overall_stay) {
      whereConditions.push('f.overall_stay = ?');
      queryParams.push(overall_stay);
    }

    if (checkin) {
      whereConditions.push('f.checkin = ?');
      queryParams.push(checkin);
    }

    if (mattress) {
      whereConditions.push('f.mattress = ?');
      queryParams.push(mattress);
    }

    if (cleanliness) {
      whereConditions.push('f.cleanliness = ?');
      queryParams.push(cleanliness);
    }

    if (search) {
      whereConditions.push('f.additional_thoughts LIKE ?');
      queryParams.push(`%${search}%`);
    }

    const whereClause =
      whereConditions.length > 0
        ? `WHERE ${whereConditions.join(' AND ')}`
        : '';

    // Validate sort field
    const validSortFields = [
      'id',
      'reservation_id',
      'overall_stay',
      'submission_date',
    ];
    const sortField = validSortFields.includes(sortBy)
      ? sortBy
      : 'submission_date';
    const orderClause = `ORDER BY f.${sortField} ${sortOrder}`;

    // Count query for pagination
    const countQuery = `
      SELECT COUNT(*) as total
      FROM feedback f
      ${whereClause}
    `;
    const countResult = await this.dataSource.query(countQuery, queryParams);
    const total = countResult[0].total;

    // Main query with pagination
    const offset = (page - 1) * limit;
    const mainQuery = `
      SELECT
        f.id,
        f.reservation_id,
        f.key_fob_reminder,
        f.has_additional_feedback,
        f.overall_stay,
        f.checkin,
        f.mattress,
        f.cleanliness,
        f.additional_thoughts,
        f.submission_date,
        f.additional_thoughts_sentiment
      FROM feedback f
      ${whereClause}
      ${orderClause}
      LIMIT ?, ?
    `;

    const feedbacks = await this.dataSource.query(mainQuery, [
      ...queryParams,
      Number(offset),
      Number(limit),
    ]);

    // Transform results
    const transformedFeedbacks = feedbacks.map((feedback) => ({
      id: feedback.id,
      reservation_id: feedback.reservation_id,
      key_fob_reminder: feedback.key_fob_reminder,
      has_additional_feedback: feedback.has_additional_feedback,
      overall_stay: feedback.overall_stay,
      checkin: feedback.checkin,
      mattress: feedback.mattress,
      cleanliness: feedback.cleanliness,
      additional_thoughts: feedback.additional_thoughts,
      submission_date: feedback.submission_date,
      additional_thoughts_sentiment: feedback.additional_thoughts_sentiment,
    }));

    // Calculate pagination
    const totalPages = Math.ceil(total / limit);
    const hasNext = page < totalPages;
    const hasPrev = page > 1;

    return {
      data: transformedFeedbacks,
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

  async findOne(reservationId: number): Promise<FeedbackDto> {
    const query = `
      SELECT
        f.id,
        f.reservation_id,
        f.key_fob_reminder,
        f.has_additional_feedback,
        f.overall_stay,
        f.checkin,
        f.mattress,
        f.cleanliness,
        f.additional_thoughts,
        f.submission_date,
        f.additional_thoughts_sentiment
      FROM feedback f
      WHERE f.reservation_id = ?
    `;

    const result = await this.dataSource.query(query, [reservationId]);

    if (!result.length) {
      throw new NotFoundException(
        `Feedback with reservation ID ${reservationId} not found`,
      );
    }

    const feedback = result[0];

    return {
      id: feedback.id,
      reservation_id: feedback.reservation_id,
      key_fob_reminder: feedback.key_fob_reminder,
      has_additional_feedback: feedback.has_additional_feedback,
      overall_stay: feedback.overall_stay,
      checkin: feedback.checkin,
      mattress: feedback.mattress,
      cleanliness: feedback.cleanliness,
      additional_thoughts: feedback.additional_thoughts,
      submission_date: feedback.submission_date,
      additional_thoughts_sentiment: feedback.additional_thoughts_sentiment,
    };
  }

  async getFeedbackStats(): Promise<any> {
    const query = `
      SELECT
        COUNT(*) as total_feedbacks,
        COUNT(CASE WHEN overall_stay IS NOT NULL THEN 1 END) as feedbacks_with_ratings,
        AVG(overall_stay) as avg_overall_stay,
        AVG(checkin) as avg_checkin,
        AVG(mattress) as avg_mattress,
        AVG(cleanliness) as avg_cleanliness,
        COUNT(CASE WHEN additional_thoughts IS NOT NULL AND additional_thoughts != '' THEN 1 END) as feedbacks_with_comments
      FROM feedback;
    `;
    const result = await this.dataSource.query(query);
    return result[0];
  }
}
