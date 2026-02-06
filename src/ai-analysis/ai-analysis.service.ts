import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BuildingKpisQueryDto } from './building-kpis-query.dto';
import { RawDataQueryDto } from './raw-data-query.dto';

export interface BuildingKpisResult {
  building: string;
  startDate: string;
  endDate: string;
  totalReservations: number;
  negativeSentimentReservations: number;
  sentimentBreakdown: {
    1: number;
    2: number;
    3: number;
    4: number;
    5: number;
  };
  cleanlinessCount: number;
  issuesCount: number;
  outstandingIssueCount: number;
  buildingMaintenanceCount: number;
}

export interface CityKpisResult {
  city: string;
  startDate: string;
  endDate: string;
  totalReservations: number;
  negativeSentimentReservations: number;
  sentimentBreakdown: {
    1: number;
    2: number;
    3: number;
    4: number;
    5: number;
  };
  cleanlinessCount: number;
  issuesCount: number;
  outstandingIssueCount: number;
  buildingMaintenanceCount: number;
}

export interface AiAnalysisRawRow {
  reservation_id: number | string;
  name: string;
  sur_name: string;
  property_id: string;
  issue_description: string;
  outstanding_issue_description: string;
  building_maintenance_description: string;
  cleanliness_description: string;
  gpt_sentiment: number | null;
  date_from: string;
  date_to: string;
}

type ReservationRow = {
  reservation_id: number | string;
  group_value: string | null;
  sentiment?: number | string | null;
};

@Injectable()
export class AiAnalysisService {
  private readonly logger = new Logger(AiAnalysisService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectConnection('listings') private readonly listingsConnection: Connection,
  ) {}

  private buildMongoReservationIdIn(reservationIdStrings: string[]): Array<string | number> {
    const out: Array<string | number> = [];
    const seen = new Set<string>();

    for (const s of reservationIdStrings) {
      const key = `s:${s}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(s);
      }

      const n = Number(s);
      if (!Number.isNaN(n)) {
        const nKey = `n:${n}`;
        if (!seen.has(nKey)) {
          seen.add(nKey);
          out.push(n);
        }
      }
    }

    return out;
  }

  async getBuildingKpis(query: BuildingKpisQueryDto): Promise<BuildingKpisResult[]> {
    return this.getGroupedKpis('building', query) as Promise<BuildingKpisResult[]>;
  }

  async getCityKpis(query: BuildingKpisQueryDto): Promise<CityKpisResult[]> {
    return this.getGroupedKpis('city', query) as Promise<CityKpisResult[]>;
  }

  async getRawData(query: RawDataQueryDto): Promise<AiAnalysisRawRow[]> {
    const now = new Date();
    const defaultEnd = now;
    const defaultStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const startDate = query.startDate ? new Date(query.startDate) : defaultStart;
    const endDate = query.endDate ? new Date(query.endDate) : defaultEnd;

    const formatDateSql = (d: Date) => d.toISOString().slice(0, 10);
    const startDateSql = formatDateSql(startDate);
    const endDateSql = formatDateSql(endDate);

    const params: any[] = [startDateSql, endDateSql];
    let sql = `
      SELECT
        r.reservation_id,
        r.name,
        r.sur_name,
        r.property_id,
        r.gpt_sentiment,
        r.date_from,
        r.date_to
      FROM reservations r
      INNER JOIN apartment_attributes aa ON r.property_id = aa.internal_name
      LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      WHERE r.date_from BETWEEN ? AND ?
        AND r.date_from <= CURDATE()
    `;

    if (query.building) {
      sql += ` AND aa.building = ?`;
      params.push(query.building);
    }

    if (query.city) {
      sql += ` AND ma.city = ?`;
      params.push(query.city);
    }

    const reservationRows: Array<{
      reservation_id: number | string;
      name: string | null;
      sur_name: string | null;
      property_id: string | null;
      gpt_sentiment: number | string | null;
      date_from: Date | string | null;
      date_to: Date | string | null;
    }> = await this.dataSource.query(sql, params);

    if (!reservationRows.length) return [];

    const reservationIds = reservationRows.map((r) => String(r.reservation_id));
    const reservationIdIn = this.buildMongoReservationIdIn(reservationIds);

    // Fetch conversation summaries and map them by link_id
    const summaryByReservationId = new Map<
      string,
      {
        issue_description?: string;
        outstanding_issue_description?: string;
        building_maintenance_description?: string;
        cleanliness_description?: string;
      }
    >();

    try {
      const collection = this.listingsConnection.db.collection('conversation_summaries');
      // Same style as getGroupedKpis(): simple find by link_id
      const cursor = collection.find({ link_id: { $in: reservationIdIn } });

      for await (const doc of cursor as any) {
        const id = String(doc.link_id);
        // If duplicates exist, keep the first one.
        if (!summaryByReservationId.has(id)) {
          summaryByReservationId.set(id, {
            issue_description: typeof doc.issue_description === 'string' ? doc.issue_description : '',
            outstanding_issue_description:
              typeof doc.outstanding_issue_description === 'string'
                ? doc.outstanding_issue_description
                : '',
            building_maintenance_description:
              typeof doc.building_maintenance_description === 'string'
                ? doc.building_maintenance_description
                : '',
            cleanliness_description:
              typeof doc.cleanliness_description === 'string' ? doc.cleanliness_description : '',
          });
        }
      }
    } catch (err) {
      this.logger.error('Failed to fetch raw Mongo conversation_summaries data', err as any);
    }

    const toIsoDate = (v: Date | string | null) => {
      if (!v) return '';
      const d = typeof v === 'string' ? new Date(v) : v;
      return Number.isNaN(d.getTime()) ? String(v) : d.toISOString();
    };

    return reservationRows.map((r) => {
      const summary = summaryByReservationId.get(String(r.reservation_id));
      const sentimentNum =
        r.gpt_sentiment === null || r.gpt_sentiment === undefined
          ? null
          : typeof r.gpt_sentiment === 'number'
            ? r.gpt_sentiment
            : Number(r.gpt_sentiment);

      return {
        reservation_id: r.reservation_id,
        name: r.name ?? '',
        sur_name: r.sur_name ?? '',
        property_id: r.property_id ?? '',
        issue_description: summary?.issue_description ?? '',
        outstanding_issue_description: summary?.outstanding_issue_description ?? '',
        building_maintenance_description: summary?.building_maintenance_description ?? '',
        cleanliness_description: summary?.cleanliness_description ?? '',
        gpt_sentiment: Number.isNaN(sentimentNum as any) ? null : sentimentNum,
        date_from: toIsoDate(r.date_from),
        date_to: toIsoDate(r.date_to),
      };
    });
  }

  private createEmptyResult(
    groupBy: 'building' | 'city',
    key: string,
    startDateSql: string,
    endDateSql: string,
  ): BuildingKpisResult | CityKpisResult {
    const base = {
      startDate: startDateSql,
      endDate: endDateSql,
      totalReservations: 0,
      negativeSentimentReservations: 0,
      sentimentBreakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      cleanlinessCount: 0,
      issuesCount: 0,
      outstandingIssueCount: 0,
      buildingMaintenanceCount: 0,
    };

    return groupBy === 'building'
      ? ({ building: key, ...base } as BuildingKpisResult)
      : ({ city: key, ...base } as CityKpisResult);
  }

  private async getGroupedKpis(
    groupBy: 'building' | 'city',
    query: BuildingKpisQueryDto,
  ): Promise<Array<BuildingKpisResult | CityKpisResult>> {
    const now = new Date();
    const defaultEnd = now;
    const defaultStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const startDate = query.startDate ? new Date(query.startDate) : defaultStart;
    const endDate = query.endDate ? new Date(query.endDate) : defaultEnd;

    const formatDateSql = (d: Date) => d.toISOString().slice(0, 10);
    const startDateSql = formatDateSql(startDate);
    const endDateSql = formatDateSql(endDate);

    const groups: string[] =
      groupBy === 'building'
        ? (await this.dataSource.query(
            `SELECT DISTINCT building AS v FROM apartment_attributes WHERE building IS NOT NULL ORDER BY building`,
          )).map((r: any) => String(r.v))
        : (await this.dataSource.query(
            `SELECT DISTINCT city AS v FROM multiunit_attributes WHERE city IS NOT NULL ORDER BY city`,
          )).map((r: any) => String(r.v));

    // Base result set: include ALL groups (even if 0 reservations)
    const resultByKey = new Map<string, BuildingKpisResult | CityKpisResult>();
    for (const key of groups) {
      resultByKey.set(key, this.createEmptyResult(groupBy, key, startDateSql, endDateSql));
    }

    const reservationIdToKey = new Map<string, string>();

    const reservationRows: ReservationRow[] =
      groupBy === 'building'
        ? await this.dataSource.query(
            `
            SELECT
              r.reservation_id,
              aa.building AS group_value,
              r.gpt_sentiment AS sentiment
            FROM reservations r
            INNER JOIN apartment_attributes aa ON r.property_id = aa.internal_name
            WHERE r.date_from BETWEEN ? AND ?
              AND r.date_from <= CURDATE()
              AND aa.building IS NOT NULL
          `,
            [startDateSql, endDateSql],
          )
        : await this.dataSource.query(
            `
            SELECT
              r.reservation_id,
              ma.city AS group_value,
              r.gpt_sentiment AS sentiment
            FROM reservations r
            INNER JOIN apartment_attributes aa ON r.property_id = aa.internal_name
            LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
            WHERE r.date_from BETWEEN ? AND ?
              AND r.date_from <= CURDATE()
              AND ma.city IS NOT NULL
          `,
            [startDateSql, endDateSql],
          );

    const reservationIdStringSet = new Set<string>();

    for (const row of reservationRows) {
      const key = row.group_value ? String(row.group_value) : null;
      if (!key) continue;

      if (!resultByKey.has(key)) {
        resultByKey.set(key, this.createEmptyResult(groupBy, key, startDateSql, endDateSql));
      }

      const reservationIdStr = String(row.reservation_id);
      reservationIdToKey.set(reservationIdStr, key);
      reservationIdStringSet.add(reservationIdStr);

      const current = resultByKey.get(key)!;
      current.totalReservations += 1;

      const value = row.sentiment;
      if (value !== null && value !== undefined) {
        const num = typeof value === 'number' ? value : Number(value);
        if (!Number.isNaN(num)) {
          if (num < 3) current.negativeSentimentReservations += 1;
          if (num >= 1 && num <= 5) {
            current.sentimentBreakdown[num as 1 | 2 | 3 | 4 | 5] += 1;
          }
        }
      }
    }

    const reservationIdStrings = Array.from(reservationIdStringSet);

    if (reservationIdStrings.length === 0) {
      return Array.from(resultByKey.values());
    }

    // Mongo: conversation_summaries, link_id matches reservation_id.
    // Keep it simple: fetch docs and read boolean fields directly.
    try {
      const collection = this.listingsConnection.db.collection('conversation_summaries');
      const reservationIdIn = this.buildMongoReservationIdIn(reservationIdStrings);
      const cursor = collection.find({ link_id: { $in: reservationIdIn } });

      for await (const doc of cursor as any) {
        const key = reservationIdToKey.get(String(doc.link_id));
        if (!key) continue;

        const bucket = resultByKey.get(key);
        if (!bucket) continue;

        if (doc.cleanliness === true) bucket.cleanlinessCount += 1;
        if (doc.issues === true) bucket.issuesCount += 1;
        if (doc.outstanding_issue === true) bucket.outstandingIssueCount += 1;
        if (doc.building_maintenance === true) bucket.buildingMaintenanceCount += 1;
      }
    } catch (err) {
      this.logger.error('Failed to compute Mongo conversation_summaries KPIs', err as any);
      // Fail open: return SQL-based metrics only
    }

    const out = Array.from(resultByKey.values());
    return groupBy === 'building'
      ? out.sort((a: any, b: any) => String(a.building).localeCompare(String(b.building)))
      : out.sort((a: any, b: any) => String(a.city).localeCompare(String(b.city)));
  }
}

