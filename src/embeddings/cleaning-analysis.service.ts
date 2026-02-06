import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class CleaningAnalysisService {
  private readonly logger = new Logger(CleaningAnalysisService.name);

  constructor(@InjectDataSource() private dataSource: DataSource) {}

  /**
   * Analyze relationship between cleaning tasks and feedback
   */
  async analyzeCleaningFeedbackCorrelation(
    reservationId: string,
  ): Promise<any> {
    try {
      const query = `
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
          f.cleanliness as feedback_cleanliness,
          res.breezeway_cleaning_id,
          res.channel_name,
          ma.multi_building as building_name,
          ma.city
        FROM reviews r
        LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
        LEFT JOIN reservations res ON r.reservation_id = res.reservation_id
        LEFT JOIN multiunit_attributes ma ON res.multiunit_id = ma.multiunit_id
        WHERE r.reservation_id = ?
      `;

      const data = await this.dataSource.query(query, [reservationId]);

      if (!data.length) {
        this.logger.warn(`No data found for reservation ${reservationId}`);
        return null;
      }

      const reservationData = data[0];

      // Analyze cleaning-related feedback
      const cleaningAnalysis = this.analyzeCleaningFeedback(reservationData);

      // Store analysis
      await this.storeCleaningAnalysis(
        reservationId,
        reservationData,
        cleaningAnalysis,
      );

      return {
        reservation_id: reservationId,
        cleaning_id: reservationData.breezeway_cleaning_id,
        analysis: cleaningAnalysis,
        timestamp: new Date(),
      };
    } catch (error) {
      this.logger.error(
        `Error analyzing cleaning feedback for ${reservationId}:`,
        error,
      );
      return null;
    }
  }

  /**
   * Analyze cleaning-related feedback
   */
  private analyzeCleaningFeedback(data: any): any {
    const analysis = {
      cleanliness_rating:
        data.roomCleanliness || data.feedback_cleanliness || null,
      overall_rating: data.overall || data.overall_stay || null,
      cleaning_mentions: 0,
      cleaning_sentiment: 'neutral',
      cleaning_issues: [],
      cleaning_praises: [],
    };

    // Combine all text fields for analysis
    const textFields = [
      data.body,
      data.private_feedback,
      data.title,
      data.additional_thoughts,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    // Count cleaning-related mentions
    const cleaningKeywords = [
      'clean',
      'dirty',
      'messy',
      'tidy',
      'spotless',
      'filthy',
      'housekeeping',
      'cleaning',
      'maid',
      'maintenance',
      'bathroom',
      'kitchen',
      'floor',
      'carpet',
      'dust',
      'stain',
      'smell',
      'odor',
      'fresh',
      'sanitized',
    ];

    cleaningKeywords.forEach((keyword) => {
      const matches = (textFields.match(new RegExp(keyword, 'g')) || []).length;
      analysis.cleaning_mentions += matches;
    });

    // Determine sentiment
    const positiveKeywords = [
      'clean',
      'spotless',
      'tidy',
      'fresh',
      'sanitized',
    ];
    const negativeKeywords = [
      'dirty',
      'messy',
      'filthy',
      'stain',
      'smell',
      'odor',
    ];

    const positiveMentions = positiveKeywords.reduce(
      (count, keyword) =>
        count + (textFields.match(new RegExp(keyword, 'g')) || []).length,
      0,
    );
    const negativeMentions = negativeKeywords.reduce(
      (count, keyword) =>
        count + (textFields.match(new RegExp(keyword, 'g')) || []).length,
      0,
    );

    if (positiveMentions > negativeMentions) {
      analysis.cleaning_sentiment = 'positive';
    } else if (negativeMentions > positiveMentions) {
      analysis.cleaning_sentiment = 'negative';
    }

    // Extract specific issues and praises
    if (textFields.includes('dirty') || textFields.includes('messy')) {
      analysis.cleaning_issues.push('general cleanliness');
    }
    if (
      textFields.includes('bathroom') &&
      (textFields.includes('dirty') || textFields.includes('messy'))
    ) {
      analysis.cleaning_issues.push('bathroom cleanliness');
    }
    if (
      textFields.includes('kitchen') &&
      (textFields.includes('dirty') || textFields.includes('messy'))
    ) {
      analysis.cleaning_issues.push('kitchen cleanliness');
    }
    if (
      textFields.includes('floor') &&
      (textFields.includes('dirty') || textFields.includes('stain'))
    ) {
      analysis.cleaning_issues.push('floor cleanliness');
    }

    if (textFields.includes('clean') && textFields.includes('excellent')) {
      analysis.cleaning_praises.push('excellent cleanliness');
    }
    if (textFields.includes('spotless') || textFields.includes('pristine')) {
      analysis.cleaning_praises.push('spotless condition');
    }

    return analysis;
  }

  /**
   * Store cleaning analysis in the feedback_embeddings table
   */
  private async storeCleaningAnalysis(
    reservationId: string,
    reservationData: any,
    analysis: any,
  ): Promise<void> {
    try {
      // Calculate cleaning quality score based on ratings
      let qualityScore = null;
      if (analysis.cleanliness_rating) {
        qualityScore = analysis.cleanliness_rating / 5; // Normalize to 0-1
      }

      // Create comprehensive cleaning analysis object
      const cleaningAnalysis = {
        breezeway_cleaning_id: reservationData.breezeway_cleaning_id,
        cleaner_user_id: null, // Would need to get from tasks table
        cleaning_quality_score: qualityScore,
        feedback_sentiment: analysis.cleaning_sentiment,
        correlation_analysis: analysis,
        analysis_timestamp: new Date(),
      };

      // Update the feedback_embeddings table with cleaning analysis
      const query = `
        UPDATE feedback_embeddings 
        SET cleaning_analysis = ? 
        WHERE reservation_id = ?
      `;

      await this.dataSource.query(query, [
        JSON.stringify(cleaningAnalysis),
        reservationId,
      ]);
    } catch (error) {
      this.logger.error('Error storing cleaning analysis:', error);
    }
  }

  /**
   * Get cleaning performance analysis for a specific cleaner
   */
  async getCleanerPerformanceAnalysis(cleanerUserId: string): Promise<any> {
    try {
      const query = `
        SELECT 
          fe.reservation_id,
          fe.cleaning_analysis,
          fe.created_at,
          r.overall,
          r.roomCleanliness,
          ma.multi_building as building_name,
          ma.city
        FROM feedback_embeddings fe
        LEFT JOIN reviews r ON fe.reservation_id = r.reservation_id
        LEFT JOIN reservations res ON fe.reservation_id = res.reservation_id
        LEFT JOIN multiunit_attributes ma ON res.multiunit_id = ma.multiunit_id
        WHERE fe.cleaning_analysis IS NOT NULL
        ORDER BY fe.created_at DESC
      `;

      const results = await this.dataSource.query(query);

      // Filter results for the specific cleaner
      const cleanerResults = results.filter((result) => {
        if (!result.cleaning_analysis) return false;

        let cleaningData;
        const analysis = result.cleaning_analysis;

        // Handle both JSON string and already parsed object
        if (typeof analysis === 'string') {
          try {
            cleaningData = JSON.parse(analysis);
          } catch (error) {
            this.logger.error(
              `Error parsing cleaning_analysis JSON in getCleanerPerformanceAnalysis:`,
              error,
            );
            return false;
          }
        } else if (typeof analysis === 'object') {
          cleaningData = analysis;
        } else {
          return false;
        }

        return cleaningData.cleaner_user_id === cleanerUserId;
      });

      if (cleanerResults.length === 0) {
        return { message: 'No cleaning data found for this cleaner' };
      }

      // Calculate performance metrics
      const performance = this.calculateCleanerPerformance(cleanerResults);

      return {
        cleaner_user_id: cleanerUserId,
        total_cleanings: cleanerResults.length,
        performance_metrics: performance,
        recent_cleanings: cleanerResults.slice(0, 10),
      };
    } catch (error) {
      this.logger.error(
        `Error analyzing cleaner performance for ${cleanerUserId}:`,
        error,
      );
      return { error: 'Failed to analyze cleaner performance' };
    }
  }

  /**
   * Calculate cleaner performance metrics
   */
  private calculateCleanerPerformance(cleanings: any[]): any {
    const metrics = {
      average_quality_score: 0 as number,
      average_overall_rating: 0 as number,
      average_cleanliness_rating: 0 as number,
      positive_feedback_percentage: 0 as number,
      negative_feedback_percentage: 0 as number,
      common_issues: [] as any[],
      common_praises: [] as any[],
    };

    let totalQualityScore = 0;
    let totalOverallRating = 0;
    let totalCleanlinessRating = 0;
    let positiveCount = 0;
    let negativeCount = 0;
    const allIssues = [];
    const allPraises = [];

    cleanings.forEach((cleaning) => {
      // Parse cleaning analysis data
      let cleaningData = null;
      if (cleaning.cleaning_analysis) {
        const analysis = cleaning.cleaning_analysis;

        // Handle both JSON string and already parsed object
        if (typeof analysis === 'string') {
          try {
            cleaningData = JSON.parse(analysis);
          } catch (error) {
            this.logger.error(
              `Error parsing cleaning_analysis JSON in calculateCleanerPerformance:`,
              error,
            );
            return;
          }
        } else if (typeof analysis === 'object') {
          cleaningData = analysis;
        }
      }

      if (cleaningData?.cleaning_quality_score) {
        totalQualityScore += cleaningData.cleaning_quality_score;
      }
      if (cleaning.overall) {
        totalOverallRating += cleaning.overall;
      }
      if (cleaning.roomCleanliness) {
        totalCleanlinessRating += cleaning.roomCleanliness;
      }

      if (cleaningData?.feedback_sentiment === 'positive') {
        positiveCount++;
      } else if (cleaningData?.feedback_sentiment === 'negative') {
        negativeCount++;
      }

      if (cleaningData?.correlation_analysis) {
        const analysis = cleaningData.correlation_analysis;
        allIssues.push(...analysis.cleaning_issues);
        allPraises.push(...analysis.cleaning_praises);
      }
    });

    const validCleanings = cleanings.length;

    if (validCleanings > 0) {
      metrics.average_quality_score = parseFloat(
        (totalQualityScore / validCleanings).toFixed(2),
      );
      metrics.average_overall_rating = parseFloat(
        (totalOverallRating / validCleanings).toFixed(2),
      );
      metrics.average_cleanliness_rating = parseFloat(
        (totalCleanlinessRating / validCleanings).toFixed(2),
      );
      metrics.positive_feedback_percentage = parseFloat(
        ((positiveCount / validCleanings) * 100).toFixed(1),
      );
      metrics.negative_feedback_percentage = parseFloat(
        ((negativeCount / validCleanings) * 100).toFixed(1),
      );
    }

    // Count common issues and praises
    const issueCounts = {};
    const praiseCounts = {};

    allIssues.forEach((issue) => {
      issueCounts[issue] = (issueCounts[issue] || 0) + 1;
    });

    allPraises.forEach((praise) => {
      praiseCounts[praise] = (praiseCounts[praise] || 0) + 1;
    });

    metrics.common_issues = Object.entries(issueCounts)
      .sort(([, a], [, b]) => (b as number) - (a as number))
      .slice(0, 5)
      .map(([issue, count]) => ({ issue, count }));

    metrics.common_praises = Object.entries(praiseCounts)
      .sort(([, a], [, b]) => (b as number) - (a as number))
      .slice(0, 5)
      .map(([praise, count]) => ({ praise, count }));

    return metrics;
  }

  /**
   * Get overall cleaning performance across all cleaners
   */
  async getOverallCleaningPerformance(): Promise<any> {
    try {
      const query = `
        SELECT 
          fe.cleaning_analysis,
          r.overall,
          r.roomCleanliness
        FROM feedback_embeddings fe
        LEFT JOIN reviews r ON fe.reservation_id = r.reservation_id
        WHERE fe.cleaning_analysis IS NOT NULL
      `;

      const results = await this.dataSource.query(query);

      // Group by cleaner_user_id
      const cleanerStats: {
        [key: string]: {
          cleaner_user_id: string;
          total_cleanings: number;
          total_quality_score: number;
          total_overall_rating: number;
          total_cleanliness_rating: number;
          positive_count: number;
          negative_count: number;
        };
      } = {};

      results.forEach((result) => {
        if (!result.cleaning_analysis) return;

        let cleaningData;
        const analysis = result.cleaning_analysis;

        // Handle both JSON string and already parsed object
        if (typeof analysis === 'string') {
          try {
            cleaningData = JSON.parse(analysis);
          } catch (error) {
            this.logger.error(
              `Error parsing cleaning_analysis JSON in getOverallCleaningPerformance:`,
              error,
            );
            return;
          }
        } else if (typeof analysis === 'object') {
          cleaningData = analysis;
        } else {
          return;
        }

        const cleanerId = cleaningData.cleaner_user_id;

        if (!cleanerId) return;

        if (!cleanerStats[cleanerId]) {
          cleanerStats[cleanerId] = {
            cleaner_user_id: cleanerId,
            total_cleanings: 0,
            total_quality_score: 0,
            total_overall_rating: 0,
            total_cleanliness_rating: 0,
            positive_count: 0,
            negative_count: 0,
          };
        }

        const stats = cleanerStats[cleanerId];
        stats.total_cleanings++;

        if (cleaningData.cleaning_quality_score) {
          stats.total_quality_score += cleaningData.cleaning_quality_score;
        }
        if (result.overall) {
          stats.total_overall_rating += result.overall;
        }
        if (result.roomCleanliness) {
          stats.total_cleanliness_rating += result.roomCleanliness;
        }
        if (cleaningData.feedback_sentiment === 'positive') {
          stats.positive_count++;
        } else if (cleaningData.feedback_sentiment === 'negative') {
          stats.negative_count++;
        }
      });

      const cleaners = Object.values(cleanerStats)
        .map((cleaner) => ({
          cleaner_user_id: cleaner.cleaner_user_id,
          total_cleanings: cleaner.total_cleanings,
          average_quality_score:
            cleaner.total_cleanings > 0
              ? (cleaner.total_quality_score / cleaner.total_cleanings).toFixed(
                  2,
                )
              : '0.00',
          average_overall_rating:
            cleaner.total_cleanings > 0
              ? (
                  cleaner.total_overall_rating / cleaner.total_cleanings
                ).toFixed(2)
              : '0.00',
          average_cleanliness_rating:
            cleaner.total_cleanings > 0
              ? (
                  cleaner.total_cleanliness_rating / cleaner.total_cleanings
                ).toFixed(2)
              : '0.00',
          positive_feedback_count: cleaner.positive_count,
          negative_feedback_count: cleaner.negative_count,
          positive_percentage:
            cleaner.total_cleanings > 0
              ? (
                  (cleaner.positive_count / cleaner.total_cleanings) *
                  100
                ).toFixed(1)
              : '0.0',
        }))
        .sort(
          (a, b) =>
            parseFloat(b.average_quality_score) -
            parseFloat(a.average_quality_score),
        );

      return {
        total_cleaners: cleaners.length,
        cleaners,
      };
    } catch (error) {
      this.logger.error('Error getting overall cleaning performance:', error);
      return { error: 'Failed to get overall cleaning performance' };
    }
  }
}
