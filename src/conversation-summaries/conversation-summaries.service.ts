import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ConversationSummariesKpisQueryDto } from './dto/conversation-summaries-kpis.dto';

export interface ConversationSummariesKpisResult {
  building?: string;
  startDate: string;
  endDate: string;
  totalReservations: number;
  buildingMaintenanceCount: number;
  cleanlinessIssuesCount: number;
  negativeSentimentReservations: number;
}

@Injectable()
export class ConversationSummariesService {
  private readonly logger = new Logger(ConversationSummariesService.name);

  constructor(
    @InjectConnection('zendesk') private readonly zendeskConnection: Connection,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async getBuildingKpis(
    query: ConversationSummariesKpisQueryDto,
  ): Promise<ConversationSummariesKpisResult> {
    const now = new Date();
    const defaultEnd = now;
    const defaultStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000); // last 30 days

    const startDate = query.startDate
      ? new Date(query.startDate)
      : defaultStart;
    const endDate = query.endDate ? new Date(query.endDate) : defaultEnd;

    // Normalize to YYYY-MM-DD for MySQL
    const formatDate = (d: Date) => d.toISOString().slice(0, 10);
    const startDateSql = formatDate(startDate);
    const endDateSql = formatDate(endDate);

    // 1) Fetch reservations for building + date range
    const params: any[] = [startDateSql, endDateSql];
    let sql = `
      SELECT 
        r.reservation_id,
        r.date_from,
        r.date_to,
        r.gpt_sentiment AS reservation_sentiment
      FROM reservations r
      INNER JOIN apartment_attributes aa ON r.property_id = aa.internal_name
      WHERE r.date_from BETWEEN ? AND ?
    `;

    if (query.building) {
      sql += ' AND aa.building = ?';
      params.push(query.building);
    }

    const reservationRows: Array<{
      reservation_id: number | string;
      date_from: Date | string;
      date_to: Date | string;
      reservation_sentiment?: number | string | null;
    }> = await this.dataSource.query(sql, params);

    const totalReservations = reservationRows.length;

    if (totalReservations === 0) {
      return {
        building: query.building,
        startDate: startDateSql,
        endDate: endDateSql,
        totalReservations: 0,
        buildingMaintenanceCount: 0,
        cleanlinessIssuesCount: 0,
        negativeSentimentReservations: 0,
      };
    }

    // 2) Compute negative sentiment reservations (reservation_sentiment < 3)
    const negativeSentimentReservations = reservationRows.filter((row) => {
      const value = row.reservation_sentiment;
      if (value === null || value === undefined) return false;
      const num = typeof value === 'number' ? value : Number(value);
      return !Number.isNaN(num) && num < 3;
    }).length;

    // 3) Fetch conversation summaries from Mongo by reservation ids
    const reservationIds = reservationRows
      .map((row) => row.reservation_id)
      .filter((id) => id !== null && id !== undefined)
      .map((id) => Number(id))
      .filter((id) => !Number.isNaN(id));

    if (reservationIds.length === 0) {
      return {
        building: query.building,
        startDate: startDateSql,
        endDate: endDateSql,
        totalReservations,
        buildingMaintenanceCount: 0,
        cleanlinessIssuesCount: 0,
        negativeSentimentReservations,
      };
    }

    try {
      // NOTE: The collection name is assumed to be exactly 'Conversation summary'
      const collection = this.zendeskConnection.db.collection(
        'Conversation summary',
      );

      const summaries = await collection
        .find({ link_id: { $in: reservationIds } })
        .project({ link_id: 1, building_maintenance: 1, cleanliness_issues: 1 })
        .toArray();

      const buildingMaintenanceCount = summaries.filter(
        (doc: any) =>
          doc.building_maintenance !== null &&
          doc.building_maintenance !== undefined &&
          doc.building_maintenance !== '',
      ).length;

      const cleanlinessIssuesCount = summaries.filter(
        (doc: any) =>
          doc.cleanliness_issues !== null &&
          doc.cleanliness_issues !== undefined &&
          doc.cleanliness_issues !== '',
      ).length;

      return {
        building: query.building,
        startDate: startDateSql,
        endDate: endDateSql,
        totalReservations,
        buildingMaintenanceCount,
        cleanlinessIssuesCount,
        negativeSentimentReservations,
      };
    } catch (error) {
      this.logger.error(
        'Error fetching KPIs from Conversation summary collection',
        error as any,
      );

      // Fail open on Mongo errors – still return SQL-based metrics
      return {
        building: query.building,
        startDate: startDateSql,
        endDate: endDateSql,
        totalReservations,
        buildingMaintenanceCount: 0,
        cleanlinessIssuesCount: 0,
        negativeSentimentReservations,
      };
    }
  }
}

