import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class MongodbIntegrationService {
  private readonly logger = new Logger(MongodbIntegrationService.name);

  constructor(
    @InjectConnection('zendesk') private zendeskConnection: Connection,
    @InjectDataSource() private dataSource: DataSource,
  ) {}

  /**
   * Get summaries for a reservation from MongoDB
   */
  async getSummariesForReservation(reservationId: string): Promise<any[]> {
    try {
      const summariesCollection = this.zendeskConnection.db.collection(
        'reservationsummaries',
      );

      const summaries = await summariesCollection
        .find({ reservation_id: parseInt(reservationId) })
        .sort({ created_at: -1 })
        .toArray();

      return summaries;
    } catch (error) {
      this.logger.error(
        `Error fetching summaries for reservation ${reservationId}:`,
        error,
      );
      return [];
    }
  }

  /**
   * Integrate feedback analysis with MongoDB summaries
   */
  async integrateFeedbackWithSummaries(reservationId: string): Promise<any> {
    try {
      // Get feedback data from SQL
      const feedbackQuery = `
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
          f.additional_thoughts,
          f.overall_stay,
          f.checkin as feedback_checkin,
          f.mattress,
          f.cleanliness as feedback_cleanliness
        FROM reviews r
        LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
        WHERE r.reservation_id = ?
      `;

      const feedbackData = await this.dataSource.query(feedbackQuery, [
        reservationId,
      ]);

      if (!feedbackData.length) {
        this.logger.warn(
          `No feedback data found for reservation ${reservationId}`,
        );
        return null;
      }

      // Get summaries from MongoDB
      const summaries = await this.getSummariesForReservation(reservationId);

      // Combine the data
      const integratedData = {
        reservation_id: reservationId,
        feedback: feedbackData[0],
        summaries: summaries,
        integration_timestamp: new Date(),
      };

      // Store integrated analysis
      await this.storeIntegratedAnalysis(integratedData);

      return integratedData;
    } catch (error) {
      this.logger.error(
        `Error integrating feedback with summaries for ${reservationId}:`,
        error,
      );
      return null;
    }
  }

  /**
   * Store integrated analysis in database
   */
  private async storeIntegratedAnalysis(data: any): Promise<void> {
    try {
      const query = `
        INSERT INTO feedback_analysis (
          reservation_id,
          analysis_type,
          analysis_result,
          confidence_score,
          model_version
        ) VALUES (?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          analysis_result = VALUES(analysis_result),
          confidence_score = VALUES(confidence_score),
          updated_at = CURRENT_TIMESTAMP
      `;

      await this.dataSource.query(query, [
        data.reservation_id,
        'mongodb_integration',
        JSON.stringify(data),
        0.8, // High confidence for integrated data
        'integration-v1',
      ]);
    } catch (error) {
      this.logger.error('Error storing integrated analysis:', error);
    }
  }

  /**
   * Get all reservations with integrated feedback and summaries
   */
  async getIntegratedFeedbackData(limit: number = 50): Promise<any[]> {
    try {
      const query = `
        SELECT 
          fa.reservation_id,
          fa.analysis_result,
          fa.created_at,
          fa.updated_at
        FROM feedback_analysis fa
        WHERE fa.analysis_type = 'mongodb_integration'
        ORDER BY fa.updated_at DESC
        LIMIT ?
      `;

      const results = await this.dataSource.query(query, [limit]);

      return results.map((result) => ({
        reservation_id: result.reservation_id,
        data: JSON.parse(result.analysis_result),
        created_at: result.created_at,
        updated_at: result.updated_at,
      }));
    } catch (error) {
      this.logger.error('Error fetching integrated feedback data:', error);
      return [];
    }
  }

  /**
   * Analyze patterns across integrated data
   */
  async analyzeIntegratedPatterns(): Promise<any> {
    try {
      const integratedData = await this.getIntegratedFeedbackData(100);

      if (integratedData.length === 0) {
        return { message: 'No integrated data available for analysis' };
      }

      // Analyze patterns
      const analysis = {
        total_reservations: integratedData.length,
        feedback_with_summaries: integratedData.filter(
          (item) => item.data.summaries && item.data.summaries.length > 0,
        ).length,
        average_ratings: this.calculateAverageRatings(integratedData),
        common_themes: this.extractCommonThemes(integratedData),
        summary_correlation: this.analyzeSummaryCorrelation(integratedData),
      };

      return analysis;
    } catch (error) {
      this.logger.error('Error analyzing integrated patterns:', error);
      return { error: 'Failed to analyze patterns' };
    }
  }

  /**
   * Calculate average ratings from integrated data
   */
  private calculateAverageRatings(data: any[]): any {
    const ratings = {
      overall: 0,
      communication: 0,
      cleanliness: 0,
      value: 0,
      location: 0,
      facilities: 0,
      checkin: 0,
      accuracy: 0,
      overall_stay: 0,
    };

    let count = 0;

    data.forEach((item) => {
      const feedback = item.data.feedback;
      if (feedback) {
        if (feedback.overall) {
          ratings.overall += feedback.overall;
          count++;
        }
        if (feedback.communication) {
          ratings.communication += feedback.communication;
        }
        if (feedback.roomCleanliness) {
          ratings.cleanliness += feedback.roomCleanliness;
        }
        if (feedback.value) {
          ratings.value += feedback.value;
        }
        if (feedback.location) {
          ratings.location += feedback.location;
        }
        if (feedback.facilities) {
          ratings.facilities += feedback.facilities;
        }
        if (feedback.checkin) {
          ratings.checkin += feedback.checkin;
        }
        if (feedback.accuracy) {
          ratings.accuracy += feedback.accuracy;
        }
        if (feedback.overall_stay) {
          ratings.overall_stay += feedback.overall_stay;
        }
      }
    });

    // Calculate averages
    Object.keys(ratings).forEach((key) => {
      if (ratings[key] > 0) {
        ratings[key] = (ratings[key] / data.length).toFixed(2);
      }
    });

    return ratings;
  }

  /**
   * Extract common themes from integrated data
   */
  private extractCommonThemes(data: any[]): string[] {
    const themes = new Set<string>();

    data.forEach((item) => {
      const feedback = item.data.feedback;
      if (feedback) {
        // Extract themes from text fields
        const textFields = [
          feedback.body,
          feedback.private_feedback,
          feedback.title,
          feedback.additional_thoughts,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        // Simple theme extraction (in production, use AI)
        if (textFields.includes('clean')) themes.add('cleanliness');
        if (textFields.includes('noise') || textFields.includes('loud'))
          themes.add('noise');
        if (textFields.includes('location') || textFields.includes('nearby'))
          themes.add('location');
        if (textFields.includes('value') || textFields.includes('price'))
          themes.add('value');
        if (
          textFields.includes('communication') ||
          textFields.includes('responsive')
        )
          themes.add('communication');
        if (textFields.includes('check-in') || textFields.includes('checkin'))
          themes.add('check-in process');
        if (
          textFields.includes('amenities') ||
          textFields.includes('facilities')
        )
          themes.add('amenities');
        if (
          textFields.includes('comfort') ||
          textFields.includes('comfortable')
        )
          themes.add('comfort');
      }
    });

    return Array.from(themes);
  }

  /**
   * Analyze correlation between summaries and feedback
   */
  private analyzeSummaryCorrelation(data: any[]): any {
    const withSummaries = data.filter(
      (item) => item.data.summaries && item.data.summaries.length > 0,
    );

    const withoutSummaries = data.filter(
      (item) => !item.data.summaries || item.data.summaries.length === 0,
    );

    return {
      reservations_with_summaries: withSummaries.length,
      reservations_without_summaries: withoutSummaries.length,
      average_rating_with_summaries:
        this.calculateAverageRatings(withSummaries),
      average_rating_without_summaries:
        this.calculateAverageRatings(withoutSummaries),
    };
  }
}
