import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import OpenAI from 'openai';
import { CategoryExtractionService } from './category-extraction.service';
import { MongodbIntegrationService } from './mongodb-integration.service';

@Injectable()
export class EmbeddingsService {
  private readonly logger = new Logger(EmbeddingsService.name);
  private openai: OpenAI;

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private categoryExtractionService: CategoryExtractionService,
    private mongodbIntegrationService: MongodbIntegrationService,
  ) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }
  /**
   * Generate embeddings for text using OpenAI's embedding model
   */
  async generateEmbedding(text: string): Promise<number[]> {
    try {
      if (!text || text.trim().length === 0) {
        return [];
      }

      // Normalize text before embedding
      const normalizedText = this.normalizeTextForEmbedding(text);

      if (!normalizedText || normalizedText.length < 10) {
        this.logger.warn('Text too short for meaningful embedding');
        return [];
      }

      const response = await this.openai.embeddings.create({
        model: 'text-embedding-3-small',
        input: normalizedText,
      });

      const embedding = response.data[0].embedding;

      // Normalize the embedding vector to unit length for better cosine similarity
      return this.normalizeVector(embedding);
    } catch (error) {
      this.logger.error('Error generating embedding:', error);
      throw new Error('Failed to generate embedding');
    }
  }

  /**
   * Normalize a vector to unit length
   */
  private normalizeVector(vector: number[]): number[] {
    const norm = Math.sqrt(vector.reduce((sum, x) => sum + x * x, 0));
    if (norm === 0) return vector;
    return vector.map((x) => x / norm);
  }

  /**
   * Process review data and generate combined embedding
   */
  async processReviewEmbeddings(reservationId: string): Promise<void> {
    try {
      // Get review data
      const reviewQuery = `
        SELECT 
          r.body,
          r.private_feedback,
          r.title,
          r.communication,
          r.roomCleanliness,
          r.value,
          r.location,
          r.facilities,
          r.checkin,
          r.accuracy,
          f.additional_thoughts,
          f.overall_stay,
          f.checkin as feedback_checkin,
          f.mattress,
          f.cleanliness as feedback_cleanliness
        FROM reviews r
        LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
        WHERE r.reservation_id = ?
      `;

      const reviewData = await this.dataSource.query(reviewQuery, [
        reservationId,
      ]);

      if (!reviewData.length) {
        this.logger.warn(
          `No review data found for reservation ${reservationId}`,
        );
        return;
      }

      const review = reviewData[0];

      // Get MongoDB summaries for this reservation
      const summaries =
        await this.mongodbIntegrationService.getSummariesForReservation(
          reservationId,
        );

      // Create combined text from all feedback sources including MongoDB summaries
      const combinedText = this.createComprehensiveFeedbackText(
        review,
        summaries,
      );

      const themes = await this.extractThemes(combinedText);
      console.log('themes', themes);

      if (!combinedText.trim()) {
        this.logger.warn(
          `No text content found for reservation ${reservationId}`,
        );
        return;
      }

      // Generate single comprehensive embedding
      const embedding = await this.generateEmbedding(combinedText);

      if (embedding.length > 0) {
        // Extract themes, keywords, and categories
        const themes = await this.extractThemes(combinedText);
        const keywords = await this.extractKeywords(combinedText);

        await this.storeEmbedding(
          reservationId,
          embedding,
          combinedText,
          themes,
          keywords,
        );

        // Extract categories and store them
        await this.extractCategories(reservationId, combinedText);
      }

      this.logger.log(
        `Processed comprehensive embedding for review ${reservationId} with ${summaries.length} MongoDB summaries`,
      );
    } catch (error) {
      this.logger.error(
        `Error processing review embeddings for ${reservationId}:`,
        error,
      );
    }
  }

  /**
   * Process comprehensive feedback embedding (replaces separate review/feedback processing)
   */
  async processComprehensiveEmbedding(reservationId: string): Promise<void> {
    // This method now handles both review and feedback data together
    return this.processReviewEmbeddings(reservationId);
  }

  /**
   * Create comprehensive feedback text combining all sources including MongoDB summaries
   * Optimized for better semantic embedding quality
   */
  private createComprehensiveFeedbackText(
    data: any,
    summaries: any[] = [],
  ): string {
    const textParts = [];

    // Primary text content (most important for semantic matching)
    if (data.body) textParts.push(data.body);
    if (data.private_feedback) textParts.push(data.private_feedback);
    if (data.title) textParts.push(data.title);
    if (data.additional_thoughts) textParts.push(data.additional_thoughts);

    // MongoDB summaries content
    if (summaries && summaries.length > 0) {
      summaries.forEach((summary) => {
        if (summary.summary) textParts.push(summary.summary);
        if (summary.short_summary) textParts.push(summary.short_summary);
      });
    }

    // Combine all text content
    let combinedText = textParts.join(' ');

    // Add contextual information in a more natural way
    const contextualInfo = [];

    // Add ratings as natural language
    if (data.roomCleanliness) {
      contextualInfo.push(
        `cleanliness rating ${data.roomCleanliness} out of 5`,
      );
    }
    if (data.communication) {
      contextualInfo.push(
        `communication rating ${data.communication} out of 5`,
      );
    }
    if (data.location) {
      contextualInfo.push(`location rating ${data.location} out of 5`);
    }
    if (data.value) {
      contextualInfo.push(`value rating ${data.value} out of 5`);
    }
    if (data.facilities) {
      contextualInfo.push(`facilities rating ${data.facilities} out of 5`);
    }

    // Add contextual info if available
    if (contextualInfo.length > 0) {
      combinedText += ' ' + contextualInfo.join(', ');
    }

    // Clean and normalize the text
    return this.normalizeTextForEmbedding(combinedText);
  }

  /**
   * Normalize text for better embedding quality
   */
  private normalizeTextForEmbedding(text: string): string {
    if (!text) return '';

    return text
      .toLowerCase()
      .replace(/\s+/g, ' ') // Normalize whitespace
      .replace(/[^\w\s.,!?-]/g, '') // Remove special characters except basic punctuation
      .trim()
      .substring(0, 2000); // Limit length to avoid token limits
  }

  /**
   * Create combined text for review analysis (legacy method - now uses comprehensive)
   */
  private createCombinedReviewText(review: any): string {
    return this.createComprehensiveFeedbackText(review);
  }

  /**
   * Extract themes from text using AI
   */
  private async extractThemes(text: string): Promise<any> {
    try {
      const systemPrompt = `
        # You are a helpful assistant that extracts the main themes from a feedback text.
        # Instructions:
        - You are given a text that is a feedback and we need to extract the positives and negatives from the text.
        - Each object in positive and negative array should be related to a topic, don't mix up the topics.
        - The topic selected should be in the review, if the topic is not in the review, then it should not be included in the output.
        - Confidence is a number between 0 and 1, where 0 is the lowest confidence and 1 is the highest confidence.
        # Inputs:
        - Text: The text to extract the themes from.
        # Output:
        - positive: An array of objects with the following fields:
            - theme: The theme of the positive feedback.
            - confidence: The confidence of the positive feedback.
        - negative: An array of objects with the following fields:
            - theme: The theme of the negative feedback.
            - confidence: The confidence of the negative feedback.
        `;
      const response = await this.openai.chat.completions.create({
        model: 'gpt-5-nano',
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: text,
          },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'positive_negative_analysis',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                positive: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      theme: { type: 'string' },
                      confidence: { type: 'number' },
                    },
                    required: ['theme', 'confidence'],
                    additionalProperties: false,
                  },
                },
                negative: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      theme: { type: 'string' },
                      confidence: { type: 'number' },
                    },
                    required: ['theme', 'confidence'],
                    additionalProperties: false,
                  },
                },
              },
              required: ['positive', 'negative'],
              additionalProperties: false,
            },
          },
        },
      });

      const content = response.choices[0]?.message?.content;
      if (!content) {
        return { positive: [], negative: [] };
      }

      return JSON.parse(content);
    } catch (error) {
      this.logger.error('Error extracting themes:', error);
      return { positive: [], negative: [] };
    }
  }

  /**
   * Extract keywords from text using AI
   */
  private async extractKeywords(text: string): Promise<any> {
    try {
      const prompt = `Extract the most important keywords and phrases from this feedback text. Return a JSON object with "keywords" array containing objects with "keyword" and "relevance" fields (0-1).

Text: ${text}

Return only valid JSON.`;

      const response = await this.openai.chat.completions.create({
        model: 'gpt-4',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
      });

      const result = response.choices[0]?.message?.content;
      return JSON.parse(result || '{"keywords": []}');
    } catch (error) {
      this.logger.error('Error extracting keywords:', error);
      return { keywords: [] };
    }
  }

  /**
   * Store comprehensive embedding in database
   */
  private async storeEmbedding(
    reservationId: string,
    embedding: number[],
    textContent: string,
    themes?: any,
    keywords?: any,
  ): Promise<void> {
    const query = `
      INSERT INTO feedback_embeddings (reservation_id, embedding_vector, combined_text_content, extracted_themes, extracted_keywords)
      VALUES (?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        embedding_vector = VALUES(embedding_vector),
        combined_text_content = VALUES(combined_text_content),
        extracted_themes = VALUES(extracted_themes),
        extracted_keywords = VALUES(extracted_keywords),
        updated_at = CURRENT_TIMESTAMP
    `;

    await this.dataSource.query(query, [
      reservationId,
      JSON.stringify(embedding),
      textContent,
      themes ? JSON.stringify(themes) : null,
      keywords ? JSON.stringify(keywords) : null,
    ]);
  }

  /**
   * Vector similarity search using comprehensive embeddings
   */
  async vectorSearch(
    queryText: string,
    threshold: number = 0.2,
    maxResults: number = 100,
  ): Promise<any[]> {
    try {
      this.logger.log(
        `Starting vector search with query: "${queryText}", threshold: ${threshold}, maxResults: ${maxResults}`,
      );

      const queryEmbedding = await this.generateEmbedding(queryText);

      if (queryEmbedding.length === 0) {
        this.logger.warn(
          'Query embedding generation failed or returned empty array',
        );
        return [];
      }

      this.logger.log(
        `Generated query embedding with ${queryEmbedding.length} dimensions`,
      );

      // First, check if we have any embeddings in the database
      const countQuery = `SELECT COUNT(*) as count FROM feedback_embeddings WHERE embedding_vector IS NOT NULL`;
      const countResult = await this.dataSource.query(countQuery);
      const totalEmbeddings = countResult[0]?.count || 0;

      this.logger.log(`Found ${totalEmbeddings} embeddings in database`);

      if (totalEmbeddings === 0) {
        this.logger.warn('No embeddings found in database');
        return [];
      }

      // Search ALL comprehensive embeddings (include embedding_vector for similarity calculation)
      const searchQuery = `
        SELECT 
          fe.reservation_id,
          fe.combined_text_content,
          fe.embedding_vector,
          fe.extracted_themes,
          fe.extracted_keywords,
          fe.extracted_topics,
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
          f.additional_thoughts,
          f.overall_stay,
          res.channel_name,
          ma.multi_building as building_name,
          ma.city
        FROM feedback_embeddings fe
        LEFT JOIN reviews r ON fe.reservation_id = r.reservation_id
        LEFT JOIN feedback f ON fe.reservation_id = f.reservation_id
        LEFT JOIN reservations res ON fe.reservation_id = res.reservation_id
        LEFT JOIN multiunit_attributes ma ON res.multiunit_id = ma.multiunit_id
        WHERE fe.embedding_vector IS NOT NULL
      `;

      const results = await this.dataSource.query(searchQuery);
      this.logger.log(`Retrieved ${results.length} results from database`);

      // Calculate cosine similarity
      const similarities = results
        .map((result) => {
          try {
            let storedEmbedding;

            // Handle different data types for embedding_vector
            if (typeof result.embedding_vector === 'string') {
              storedEmbedding = JSON.parse(result.embedding_vector);
            } else if (Array.isArray(result.embedding_vector)) {
              storedEmbedding = result.embedding_vector;
            } else {
              this.logger.warn(
                `Invalid embedding_vector type for reservation ${result.reservation_id}: ${typeof result.embedding_vector}`,
              );
              return null;
            }

            // Validate that storedEmbedding is an array of numbers
            if (
              !Array.isArray(storedEmbedding) ||
              storedEmbedding.length === 0
            ) {
              this.logger.warn(
                `Invalid embedding_vector format for reservation ${result.reservation_id}`,
              );
              return null;
            }

            const similarity = this.cosineSimilarity(
              queryEmbedding,
              storedEmbedding,
            );

            // Return result without embedding_vector field
            const { embedding_vector, ...resultWithoutEmbedding } = result;
            return {
              ...resultWithoutEmbedding,
              similarity,
            };
          } catch (error) {
            this.logger.error(
              `Error parsing embedding_vector for reservation ${result.reservation_id}:`,
              error,
            );
            this.logger.debug(
              `Problematic embedding_vector: ${result.embedding_vector?.substring(0, 50)}...`,
            );
            return null;
          }
        })
        .filter((result) => result !== null);

      this.logger.log(
        `Calculated similarities for ${similarities.length} results`,
      );

      // Filter by threshold and sort by similarity (score-based)
      const filteredResults = similarities
        .filter((result) => result.similarity >= threshold)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, maxResults); // Cap at maxResults to prevent excessive data

      this.logger.log(
        `After filtering (threshold: ${threshold}): ${filteredResults.length} results`,
      );

      return filteredResults;
    } catch (error) {
      this.logger.error('Error in vector search:', error);
      return [];
    }
  }

  /**
   * Calculate cosine similarity between two vectors
   */
  private cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) return 0;

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    if (normA === 0 || normB === 0) return 0;

    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  /**
   * Get themes and keywords for a reservation
   */
  async getThemesAndKeywords(reservationId: string): Promise<any> {
    try {
      const query = `
        SELECT 
          extracted_themes,
          extracted_keywords,
          text_content
        FROM feedback_embeddings
        WHERE reservation_id = ?
      `;

      const result = await this.dataSource.query(query, [reservationId]);

      if (!result.length) {
        return {
          themes: { positive: [], negative: [] },
          keywords: { keywords: [] },
        };
      }

      const data = result[0];

      // Safe JSON parsing for themes
      let themes = { positive: [], negative: [] };
      if (data.extracted_themes) {
        if (typeof data.extracted_themes === 'string') {
          try {
            themes = JSON.parse(data.extracted_themes);
          } catch (error) {
            this.logger.error(
              `Error parsing extracted_themes JSON for ${reservationId}:`,
              error,
            );
          }
        } else if (typeof data.extracted_themes === 'object') {
          themes = data.extracted_themes;
        }
      }

      // Safe JSON parsing for keywords
      let keywords = { keywords: [] };
      if (data.extracted_keywords) {
        if (typeof data.extracted_keywords === 'string') {
          try {
            keywords = JSON.parse(data.extracted_keywords);
          } catch (error) {
            this.logger.error(
              `Error parsing extracted_keywords JSON for ${reservationId}:`,
              error,
            );
          }
        } else if (typeof data.extracted_keywords === 'object') {
          keywords = data.extracted_keywords;
        }
      }

      return {
        themes,
        keywords,
        textContent: data.text_content,
      };
    } catch (error) {
      this.logger.error(
        `Error getting themes and keywords for ${reservationId}:`,
        error,
      );
      return {
        themes: { positive: [], negative: [] },
        keywords: { keywords: [] },
      };
    }
  }

  /**
   * Get all themes across all feedback
   */
  async getAllThemes(): Promise<any> {
    try {
      const query = `
        SELECT 
          extracted_themes,
          reservation_id
        FROM feedback_embeddings
        WHERE extracted_themes IS NOT NULL
      `;

      const results = await this.dataSource.query(query);

      const allThemes = { positive: [], negative: [] };

      results.forEach((result) => {
        let themes;
        const extractedThemes = result.extracted_themes;

        // Handle both JSON string and already parsed object
        if (typeof extractedThemes === 'string') {
          try {
            themes = JSON.parse(extractedThemes);
          } catch (error) {
            this.logger.error(
              `Error parsing extracted_themes JSON in getAllThemes:`,
              error,
            );
            return;
          }
        } else if (typeof extractedThemes === 'object') {
          themes = extractedThemes;
        } else {
          return;
        }

        if (themes && themes.positive)
          allThemes.positive.push(...themes.positive);
        if (themes && themes.negative)
          allThemes.negative.push(...themes.negative);
      });

      return allThemes;
    } catch (error) {
      this.logger.error('Error getting all themes:', error);
      return { positive: [], negative: [] };
    }
  }

  /**
   * Build WHERE clause for negative review detection based on filter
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
      default:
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
    }

    return conditions.join(' OR ');
  }

  /**
   * Get filter description for response
   */
  private getFilterDescription(filter?: string): string {
    switch (filter) {
      case 'ratings':
        return 'ratings < 5.0 (excluding null and 5.0)';
      case 'gpt':
        return 'gpt_satisfaction_core_negative exists';
      case 'sentiment':
        return 'gpt_sentiment < 3';
      case 'feedback':
        return 'feedback overall_stay <= 4';
      case 'all':
      default:
        return 'Multiple criteria: ratings < 5.0, gpt_satisfaction_core_negative exists, gpt_sentiment < 3, or feedback overall_stay <= 4';
    }
  }

  /**
   * Analyze keyword themes in negative reviews with frequency counts
   * Negative reviews are defined by multiple criteria:
   * - ratings not null and less than 5.0
   * - gpt_satisfaction_core_negative field exists (not null/empty)
   * - gpt_sentiment < 3
   * - feedback overall_stay <= 4 (ignoring 0 or null)
   * Optimized for visualization with grouped themes and filtered results
   */
  async getNegativeReviewThemes(filter?: string): Promise<any> {
    try {
      this.logger.log(
        `Analyzing negative review themes with filter: ${filter || 'all'}`,
      );

      // Get total review count and date range
      const totalReviewsQuery = `
        SELECT 
          COUNT(*) as totalReviews,
          MIN(r.createdDateTime) as earliestReview,
          MAX(r.createdDateTime) as latestReview
        FROM reviews r
        WHERE r.createdDateTime IS NOT NULL
      `;

      const totalReviewsResult = await this.dataSource.query(totalReviewsQuery);
      const totalReviews = totalReviewsResult[0]?.totalReviews || 0;
      const earliestReview = totalReviewsResult[0]?.earliestReview;
      const latestReview = totalReviewsResult[0]?.latestReview;

      // Build WHERE clause based on filter
      const whereClause = this.buildNegativeReviewWhereClause(filter);

      // Get negative reviews with themes based on filter criteria
      const negativeReviewsQuery = `
        SELECT 
          fe.extracted_themes,
          fe.extracted_keywords,
          r.createdDateTime,
          r.ratings,
          r.overall,
          res.gpt_satisfaction_core_negative,
          res.gpt_sentiment,
          f.overall_stay
        FROM feedback_embeddings fe
        LEFT JOIN reviews r ON fe.reservation_id = r.reservation_id
        LEFT JOIN reservations res ON r.reservation_id = res.reservation_id
        LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
        WHERE fe.extracted_themes IS NOT NULL
        AND (${whereClause})
      `;

      const results = await this.dataSource.query(negativeReviewsQuery);
      this.logger.log(`Found ${results.length} negative reviews with themes`);

      // Analyze themes and keywords with frequency counts
      const themeFrequency = new Map<string, number>();
      const keywordFrequency = new Map<string, number>();

      results.forEach((result) => {
        // Parse themes
        let themes = { positive: [], negative: [] };
        if (result.extracted_themes) {
          if (typeof result.extracted_themes === 'string') {
            try {
              themes = JSON.parse(result.extracted_themes);
            } catch (error) {
              this.logger.error(`Error parsing themes:`, error);
              return;
            }
          } else if (typeof result.extracted_themes === 'object') {
            themes = result.extracted_themes;
          }
        }

        // Parse keywords
        let keywords = { keywords: [] };
        if (result.extracted_keywords) {
          if (typeof result.extracted_keywords === 'string') {
            try {
              keywords = JSON.parse(result.extracted_keywords);
            } catch (error) {
              this.logger.error(`Error parsing keywords:`, error);
            }
          } else if (typeof result.extracted_keywords === 'object') {
            keywords = result.extracted_keywords;
          }
        }

        // Count negative themes - extract theme string from objects
        if (themes.negative && Array.isArray(themes.negative)) {
          themes.negative.forEach((theme) => {
            let themeString = '';

            // Handle theme object structure: {"theme": "Cleanliness", "confidence": 1}
            if (typeof theme === 'object' && theme.theme) {
              themeString = theme.theme;
            } else if (typeof theme === 'string') {
              themeString = theme;
            }

            if (themeString && themeString.trim()) {
              const themeKey = themeString.toLowerCase().trim();
              themeFrequency.set(
                themeKey,
                (themeFrequency.get(themeKey) || 0) + 1,
              );
            }
          });
        }

        // Count keywords - extract keyword string from objects
        if (keywords.keywords && Array.isArray(keywords.keywords)) {
          keywords.keywords.forEach((keyword) => {
            let keywordString = '';

            // Handle keyword object structure: {"keyword": "Good location", "relevance": 0.9}
            if (typeof keyword === 'object' && keyword.keyword) {
              keywordString = keyword.keyword;
            } else if (typeof keyword === 'string') {
              keywordString = keyword;
            }

            if (keywordString && keywordString.trim()) {
              const keywordKey = keywordString.toLowerCase().trim();
              keywordFrequency.set(
                keywordKey,
                (keywordFrequency.get(keywordKey) || 0) + 1,
              );
            }
          });
        }
      });

      // Group and optimize themes for visualization
      const groupedThemes = this.groupSimilarThemes(themeFrequency);
      const optimizedKeywords = this.optimizeKeywords(keywordFrequency);

      // Filter out low-impact themes (less than 3 occurrences)
      const filteredThemes = groupedThemes.filter((theme) => theme.count >= 3);
      const filteredKeywords = optimizedKeywords.filter(
        (keyword) => keyword.count >= 3,
      );

      // Calculate negative reviews count (ratings 1-9) from total reviews
      const negativeReviewsCount = results.length;
      const negativePercentage =
        totalReviews > 0
          ? ((negativeReviewsCount / totalReviews) * 100).toFixed(1)
          : '0.0';

      const response = {
        summary: {
          totalReviews: totalReviews,
          negativeReviews: negativeReviewsCount,
          negativePercentage: negativePercentage,
          filter: filter || 'all',
          negativeThreshold: this.getFilterDescription(filter),
          dateRange: {
            from: earliestReview
              ? new Date(earliestReview).toISOString().split('T')[0]
              : null,
            to: latestReview
              ? new Date(latestReview).toISOString().split('T')[0]
              : null,
          },
          uniqueThemes: filteredThemes.length,
          uniqueKeywords: filteredKeywords.length,
          totalRawThemes: themeFrequency.size,
          totalRawKeywords: keywordFrequency.size,
        },
        themes: filteredThemes,
        keywords: filteredKeywords,
      };

      this.logger.log(
        `Analysis complete: ${filteredThemes.length} optimized themes, ${filteredKeywords.length} optimized keywords`,
      );

      return response;
    } catch (error) {
      this.logger.error('Error analyzing negative review themes:', error);
      return {
        summary: {
          totalReviews: 0,
          negativeReviews: 0,
          negativePercentage: '0.0',
          negativeThreshold:
            'Multiple criteria: ratings < 5.0, gpt_satisfaction_core_negative exists, gpt_sentiment < 3, or feedback overall_stay <= 4',
          dateRange: { from: null, to: null },
          uniqueThemes: 0,
          uniqueKeywords: 0,
          totalRawThemes: 0,
          totalRawKeywords: 0,
        },
        themes: [],
        keywords: [],
        error: error.message,
      };
    }
  }

  /**
   * Group similar themes together for better visualization
   * Filters out positive-sounding themes since we're analyzing negative reviews
   */
  private groupSimilarThemes(
    themeFrequency: Map<string, number>,
  ): Array<{ theme: string; count: number }> {
    const themeGroups = new Map<
      string,
      { theme: string; count: number; variations: string[] }
    >();

    // Define positive theme patterns to exclude (since we're analyzing negative reviews)
    const positiveThemePatterns = [
      'good',
      'great',
      'excellent',
      'amazing',
      'wonderful',
      'fantastic',
      'perfect',
      'outstanding',
      'responsive',
      'responsiveness',
      'quick response',
      'fast response',
      'helpful',
      'friendly',
      'clean',
      'spotless',
      'immaculate',
      'pristine',
      'well maintained',
      'well-kept',
      'comfortable',
      'cozy',
      'spacious',
      'roomy',
      'bright',
      'well lit',
      'well-lit',
      'convenient',
      'accessible',
      'easy access',
      'walking distance',
      'close to',
      'value for money',
      'worth it',
      'affordable',
      'reasonable price',
      'good price',
      'recommend',
      'would stay again',
      'will return',
      'loved it',
      'enjoyed',
      '10 out of 10',
      '10/10',
      'five stars',
      '5 stars',
      'top rated',
      'highly rated',
    ];

    // Define theme grouping rules (only negative/problematic themes)
    const themeGroupingRules = {
      'cleanliness issues': [
        'cleanliness',
        'room cleanliness',
        'bathroom cleanliness',
        'dirty',
        'messy',
        'stains',
        'dust',
      ],
      'check-in problems': [
        'check-in',
        'check-in experience',
        'check-in process',
        'check-in time',
        'check-in instructions',
        'access issues',
      ],
      'value concerns': [
        'value',
        'price',
        'expensive',
        'overpriced',
        'not worth it',
        'waste of money',
      ],
      'location issues': [
        'location',
        'neighborhood',
        'area',
        'distance',
        'far from',
        'inconvenient location',
      ],
      'noise problems': [
        'noise',
        'construction noise',
        'noise from neighbors',
        'loud',
        'noisy',
        'disturbing',
      ],
      'amenity issues': [
        'amenities',
        'kitchen amenities',
        'bathroom amenities',
        'missing amenities',
        'lack of amenities',
        'broken amenities',
      ],
      'kitchen problems': [
        'kitchen',
        'kitchen equipment',
        'kitchen supplies',
        'kitchen utensils',
        'lack of kitchen supplies',
        'broken kitchen',
      ],
      'bedding issues': [
        'bedding',
        'mattress',
        'mattress comfort',
        'bed comfort',
        'sleep',
        'uncomfortable bed',
        'hard mattress',
      ],
      'communication problems': [
        'communication',
        'host communication',
        'response',
        'contact',
        'unresponsive',
        'poor communication',
      ],
      'maintenance issues': [
        'maintenance',
        'maintenance issues',
        'repairs',
        'broken',
        'damaged',
        'needs repair',
      ],
      'safety concerns': [
        'safety',
        'security',
        'unsafe',
        'security issues',
        'safety concerns',
      ],
      'lighting problems': [
        'lighting',
        'lights',
        'dark',
        'dim',
        'poor lighting',
        'not enough light',
      ],
      'parking issues': [
        'parking',
        'car',
        'vehicle',
        'garage',
        'no parking',
        'parking problems',
      ],
      'smell issues': [
        'smell',
        'odor',
        'stinky',
        'bad smell',
        'unpleasant odor',
      ],
    };

    // Process each theme
    for (const [theme, count] of themeFrequency.entries()) {
      // Skip positive-sounding themes
      if (
        positiveThemePatterns.some((pattern) =>
          theme.toLowerCase().includes(pattern.toLowerCase()),
        )
      ) {
        continue;
      }

      let grouped = false;

      // Check if theme matches any grouping rule
      for (const [groupName, variations] of Object.entries(
        themeGroupingRules,
      )) {
        if (
          variations.some(
            (variation) =>
              theme.includes(variation) || variation.includes(theme),
          )
        ) {
          if (themeGroups.has(groupName)) {
            const existing = themeGroups.get(groupName);
            existing.count += count;
            existing.variations.push(theme);
          } else {
            themeGroups.set(groupName, {
              theme: groupName,
              count: count,
              variations: [theme],
            });
          }
          grouped = true;
          break;
        }
      }

      // If no grouping found, keep as individual theme (but still filter positive ones)
      if (!grouped) {
        themeGroups.set(theme, {
          theme: theme,
          count: count,
          variations: [theme],
        });
      }
    }

    // Convert to array and sort by count
    return Array.from(themeGroups.values())
      .map((group) => ({ theme: group.theme, count: group.count }))
      .sort((a, b) => b.count - a.count);
  }

  /**
   * Optimize keywords by grouping similar ones and filtering low-impact ones
   * Filters out positive-sounding keywords since we're analyzing negative reviews
   */
  private optimizeKeywords(
    keywordFrequency: Map<string, number>,
  ): Array<{ keyword: string; count: number }> {
    const keywordGroups = new Map<string, { keyword: string; count: number }>();

    // Define positive keyword patterns to exclude (since we're analyzing negative reviews)
    const positiveKeywordPatterns = [
      'good',
      'great',
      'excellent',
      'amazing',
      'wonderful',
      'fantastic',
      'perfect',
      'outstanding',
      'responsive',
      'responsiveness',
      'quick response',
      'fast response',
      'helpful',
      'friendly',
      'clean',
      'spotless',
      'immaculate',
      'pristine',
      'well maintained',
      'well-kept',
      'comfortable',
      'cozy',
      'spacious',
      'roomy',
      'bright',
      'well lit',
      'well-lit',
      'convenient',
      'accessible',
      'easy access',
      'walking distance',
      'close to',
      'value for money',
      'worth it',
      'affordable',
      'reasonable price',
      'good price',
      'recommend',
      'would stay again',
      'will return',
      'loved it',
      'enjoyed',
      '10 out of 10',
      '10/10',
      'five stars',
      '5 stars',
      'top rated',
      'highly rated',
      'beautiful',
      'lovely',
      'nice',
      'pleasant',
      'satisfied',
      'happy',
      'delighted',
    ];

    // Define keyword grouping rules (only negative/problematic keywords)
    const keywordGroupingRules = {
      'kitchen supply issues': [
        'kitchen supplies',
        'kitchen utensils',
        'kitchen equipment',
        'cooking supplies',
        'missing kitchen',
        'lack of kitchen',
      ],
      'bathroom item problems': [
        'washcloths',
        'towels',
        'bathroom supplies',
        'bathroom amenities',
        'missing towels',
        'no washcloths',
      ],
      'bed comfort issues': [
        'mattress',
        'bed',
        'sleep',
        'uncomfortable',
        'hard mattress',
        'bad bed',
        'poor sleep',
      ],
      'check-in problems': [
        'check-in',
        'keys',
        'access',
        'instructions',
        'directions',
        'key issues',
        'access problems',
      ],
      'noise issues': [
        'noise',
        'loud',
        'construction',
        'neighbors',
        'traffic',
        'disturbing',
        'noisy',
      ],
      'cleanliness problems': [
        'dirty',
        'messy',
        'stains',
        'dust',
        'filthy',
        'unclean',
        'not clean',
      ],
      'location issues': [
        'location',
        'distance',
        'far from',
        'inconvenient',
        'bad location',
        'remote',
      ],
      'value problems': [
        'expensive',
        'overpriced',
        'not worth it',
        'waste of money',
        'too expensive',
        'bad value',
      ],
      'communication issues': [
        'communication',
        'unresponsive',
        'poor communication',
        'no response',
        'bad communication',
      ],
    };

    // Process each keyword
    for (const [keyword, count] of keywordFrequency.entries()) {
      // Skip positive-sounding keywords
      if (
        positiveKeywordPatterns.some((pattern) =>
          keyword.toLowerCase().includes(pattern.toLowerCase()),
        )
      ) {
        continue;
      }

      let grouped = false;

      // Check if keyword matches any grouping rule
      for (const [groupName, variations] of Object.entries(
        keywordGroupingRules,
      )) {
        if (
          variations.some(
            (variation) =>
              keyword.includes(variation) || variation.includes(keyword),
          )
        ) {
          if (keywordGroups.has(groupName)) {
            keywordGroups.get(groupName).count += count;
          } else {
            keywordGroups.set(groupName, { keyword: groupName, count: count });
          }
          grouped = true;
          break;
        }
      }

      // If no grouping found, keep as individual keyword (but still filter positive ones)
      if (!grouped) {
        keywordGroups.set(keyword, { keyword: keyword, count: count });
      }
    }

    // Convert to array and sort by count
    return Array.from(keywordGroups.values()).sort((a, b) => b.count - a.count);
  }

  /**
   * Get overall average rating by multiunit_id for a given time range
   */
  async getOverallAverageByMultiunit(
    dateFrom?: string,
    dateTo?: string,
    multiunitIds?: string[],
    filter?: string,
  ): Promise<any> {
    try {
      this.logger.log(
        `Getting overall average by multiunit from ${dateFrom} to ${dateTo}`,
      );

      // Build WHERE conditions
      const whereConditions = [];
      const queryParams = [];

      // Date range filter
      if (dateFrom) {
        whereConditions.push('r.createdDateTime >= ?');
        queryParams.push(dateFrom);
      }
      if (dateTo) {
        whereConditions.push('r.createdDateTime <= ?');
        queryParams.push(dateTo);
      }

      // Multiunit filter
      if (multiunitIds && multiunitIds.length > 0) {
        const placeholders = multiunitIds.map(() => '?').join(',');
        whereConditions.push(
          `COALESCE(res.multiunit_id, 'unknown') IN (${placeholders})`,
        );
        queryParams.push(...multiunitIds);
      }

      // Apply filter conditions
      if (filter) {
        const filterCondition = this.buildNegativeReviewWhereClause(filter);
        whereConditions.push(`(${filterCondition})`);
      } else {
        // Default: only include reviews with ratings
        whereConditions.push('r.ratings IS NOT NULL');
      }

      const whereClause =
        whereConditions.length > 0
          ? `WHERE ${whereConditions.join(' AND ')}`
          : '';

      const query = `
        SELECT 
          COALESCE(res.multiunit_id, 'unknown') as multiunit_id,
          COALESCE(ma.multi_building, 'Unknown Building') as building_name,
          COALESCE(ma.city, 'Unknown City') as city,
          COUNT(*) as review_count,
          AVG(r.ratings) as average_rating,
          MIN(r.ratings) as min_rating,
          MAX(r.ratings) as max_rating,
          MIN(r.createdDateTime) as earliest_review,
          MAX(r.createdDateTime) as latest_review
        FROM reviews r
        LEFT JOIN reservations res ON r.reservation_id = res.reservation_id
        LEFT JOIN multiunit_attributes ma ON res.multiunit_id = ma.multiunit_id
        LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
        ${whereClause}
        GROUP BY COALESCE(res.multiunit_id, 'unknown'), COALESCE(ma.multi_building, 'Unknown Building'), COALESCE(ma.city, 'Unknown City')
        HAVING COUNT(*) > 0
        ORDER BY average_rating DESC, review_count DESC
      `;

      const results = await this.dataSource.query(query, queryParams);
      this.logger.log(`Found ${results.length} multiunits with reviews`);

      // Calculate overall statistics
      const totalReviewsWithRatings = results.reduce(
        (sum, row) => sum + parseInt(row.review_count),
        0,
      );

      // Calculate weighted average across all multiunits (weighted by review count)
      let overallAverage = 0;
      if (totalReviewsWithRatings > 0) {
        const weightedSum = results.reduce((sum, row) => {
          const reviewCount = parseInt(row.review_count);
          const avgRating = parseFloat(row.average_rating);
          return sum + avgRating * reviewCount;
        }, 0);
        overallAverage = parseFloat(
          (weightedSum / totalReviewsWithRatings).toFixed(2),
        );
      }

      // Get total reviews count (including those without ratings) with same filters as main query
      const totalReviewsWhereConditions = [...whereConditions];
      if (filter) {
        // Replace filter condition with basic date check
        const filterIndex = totalReviewsWhereConditions.findIndex(
          (condition) => condition.includes('(') && condition.includes(')'),
        );
        if (filterIndex !== -1) {
          totalReviewsWhereConditions[filterIndex] =
            'r.createdDateTime IS NOT NULL';
        }
      } else {
        // Replace ratings check with date check
        const ratingsIndex = totalReviewsWhereConditions.findIndex(
          (condition) => condition.includes('r.ratings IS NOT NULL'),
        );
        if (ratingsIndex !== -1) {
          totalReviewsWhereConditions[ratingsIndex] =
            'r.createdDateTime IS NOT NULL';
        }
      }

      const totalReviewsWhereClause =
        totalReviewsWhereConditions.length > 0
          ? `WHERE ${totalReviewsWhereConditions.join(' AND ')}`
          : '';

      const totalReviewsQuery = `
        SELECT COUNT(*) as totalReviews
        FROM reviews r
        LEFT JOIN reservations res ON r.reservation_id = res.reservation_id
        LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
        ${totalReviewsWhereClause}
      `;
      const totalReviewsResult = await this.dataSource.query(
        totalReviewsQuery,
        queryParams,
      );
      const totalReviews = totalReviewsResult[0]?.totalReviews || 0;

      const response = {
        summary: {
          totalMultiunits: results.length,
          totalReviews: totalReviews,
          totalReviewsWithRatings: totalReviewsWithRatings,
          overallAverage: overallAverage,
          dateRange: {
            from: dateFrom || 'all time',
            to: dateTo || 'all time',
          },
          filters: {
            multiunitIds: multiunitIds || 'all',
            dateFrom: dateFrom || 'all time',
            dateTo: dateTo || 'all time',
            filter: filter || 'ratings only',
            filterDescription: this.getFilterDescription(filter),
          },
        },
        multiunits: results.map((row) => ({
          multiunit_id: row.multiunit_id,
          building_name: row.building_name,
          city: row.city,
          review_count: parseInt(row.review_count),
          average_rating: parseFloat(row.average_rating).toFixed(2),
          min_rating: parseInt(row.min_rating),
          max_rating: parseInt(row.max_rating),
          rating_range: `${parseInt(row.min_rating)}-${parseInt(row.max_rating)}`,
          date_range: {
            earliest: row.earliest_review
              ? new Date(row.earliest_review).toISOString().split('T')[0]
              : null,
            latest: row.latest_review
              ? new Date(row.latest_review).toISOString().split('T')[0]
              : null,
          },
        })),
      };

      this.logger.log(
        `Overall average analysis complete: ${results.length} multiunits, ${totalReviews} total reviews`,
      );

      return response;
    } catch (error) {
      this.logger.error('Error getting overall average by multiunit:', error);
      return {
        summary: {
          totalMultiunits: 0,
          totalReviews: 0,
          overallAverage: 0,
          dateRange: { from: null, to: null },
          filters: { multiunitIds: null, dateFrom: null, dateTo: null },
        },
        multiunits: [],
        error: error.message,
      };
    }
  }

  /**
   * Get review counts grouped by overall rating (1-5 stars, converted from 0-10 scale)
   */
  async getReviewCountsByRating(): Promise<any> {
    try {
      this.logger.log('Getting review counts by rating');

      const query = `
        SELECT 
          CASE 
            WHEN r.overall IS NULL THEN 0
            ELSE r.overall
          END as overall,
          COUNT(*) as count
        FROM reviews r
        GROUP BY 
          CASE 
            WHEN r.overall IS NULL THEN 0
            ELSE r.overall
          END
        ORDER BY 
          CASE 
            WHEN r.overall IS NULL THEN 0
            ELSE r.overall
          END ASC
      `;

      const results = await this.dataSource.query(query);
      this.logger.log(`Found ${results.length} rating groups`);

      // Initialize all ratings with 0 count (1-5 scale)
      const ratingCounts = {
        1: 0,
        2: 0,
        3: 0,
        4: 0,
        5: 0,
      };

      // Fill in actual counts (convert from 0-10 scale to 1-5 scale)
      results.forEach((result) => {
        const originalRating = parseInt(result.overall);
        if (originalRating >= 0 && originalRating <= 10) {
          // Convert 0-10 scale to 1-5 scale
          const convertedRating = Math.round(originalRating / 2) + 1;
          // Ensure it stays within 1-5 range
          const finalRating = Math.max(1, Math.min(5, convertedRating));
          ratingCounts[finalRating] += result.count;
        }
      });

      // Calculate totals and percentages
      const totalReviews = Object.values(ratingCounts).reduce(
        (sum, count) => sum + count,
        0,
      );
      const negativeReviews = ratingCounts[1] + ratingCounts[2];
      const positiveReviews = ratingCounts[4] + ratingCounts[5];

      const response = {
        summary: {
          totalReviews: totalReviews,
          negativeReviews: negativeReviews,
          positiveReviews: positiveReviews,
          negativePercentage:
            totalReviews > 0
              ? ((negativeReviews / totalReviews) * 100).toFixed(1)
              : '0.0',
          positivePercentage:
            totalReviews > 0
              ? ((positiveReviews / totalReviews) * 100).toFixed(1)
              : '0.0',
        },
        ratingCounts: ratingCounts,
        ratingBreakdown: [
          {
            rating: 0,
            count: ratingCounts[0],
            percentage:
              totalReviews > 0
                ? ((ratingCounts[0] / totalReviews) * 100).toFixed(1)
                : '0.0',
          },
          {
            rating: 1,
            count: ratingCounts[1],
            percentage:
              totalReviews > 0
                ? ((ratingCounts[1] / totalReviews) * 100).toFixed(1)
                : '0.0',
          },
          {
            rating: 2,
            count: ratingCounts[2],
            percentage:
              totalReviews > 0
                ? ((ratingCounts[2] / totalReviews) * 100).toFixed(1)
                : '0.0',
          },
          {
            rating: 3,
            count: ratingCounts[3],
            percentage:
              totalReviews > 0
                ? ((ratingCounts[3] / totalReviews) * 100).toFixed(1)
                : '0.0',
          },
          {
            rating: 4,
            count: ratingCounts[4],
            percentage:
              totalReviews > 0
                ? ((ratingCounts[4] / totalReviews) * 100).toFixed(1)
                : '0.0',
          },
          {
            rating: 5,
            count: ratingCounts[5],
            percentage:
              totalReviews > 0
                ? ((ratingCounts[5] / totalReviews) * 100).toFixed(1)
                : '0.0',
          },
          {
            rating: 6,
            count: ratingCounts[6],
            percentage:
              totalReviews > 0
                ? ((ratingCounts[6] / totalReviews) * 100).toFixed(1)
                : '0.0',
          },
          {
            rating: 7,
            count: ratingCounts[7],
            percentage:
              totalReviews > 0
                ? ((ratingCounts[7] / totalReviews) * 100).toFixed(1)
                : '0.0',
          },
          {
            rating: 8,
            count: ratingCounts[8],
            percentage:
              totalReviews > 0
                ? ((ratingCounts[8] / totalReviews) * 100).toFixed(1)
                : '0.0',
          },
          {
            rating: 9,
            count: ratingCounts[9],
            percentage:
              totalReviews > 0
                ? ((ratingCounts[9] / totalReviews) * 100).toFixed(1)
                : '0.0',
          },
          {
            rating: 10,
            count: ratingCounts[10],
            percentage:
              totalReviews > 0
                ? ((ratingCounts[10] / totalReviews) * 100).toFixed(1)
                : '0.0',
          },
        ],
      };

      return response;
    } catch (error) {
      this.logger.error('Error getting review counts by rating:', error);
      return {
        summary: {
          totalReviews: 0,
          negativeReviews: 0,
          positiveReviews: 0,
          negativePercentage: '0.0',
          positivePercentage: '0.0',
        },
        ratingCounts: {
          0: 0,
          1: 0,
          2: 0,
          3: 0,
          4: 0,
          5: 0,
          6: 0,
          7: 0,
          8: 0,
          9: 0,
          10: 0,
        },
        ratingBreakdown: [],
        error: error.message,
      };
    }
  }

  /**
   * Find embeddings that need to be updated (optimized query)
   */
  async findStaleEmbeddings(): Promise<any[]> {
    try {
      const query = `
        SELECT 
          fe.reservation_id,
          fe.updated_at as embedding_updated,
          GREATEST(
            COALESCE(r.LastUpdatedDateTime, '1900-01-01'),
            COALESCE(f.updated_at, '1900-01-01')
          ) as latest_update
        FROM feedback_embeddings fe
        LEFT JOIN reviews r ON fe.reservation_id = r.reservation_id
        LEFT JOIN feedback f ON fe.reservation_id = f.reservation_id
        WHERE fe.updated_at < GREATEST(
          COALESCE(r.LastUpdatedDateTime, '1900-01-01'),
          COALESCE(f.updated_at, '1900-01-01')
        )
        ORDER BY fe.updated_at ASC
        LIMIT 100
      `;

      return await this.dataSource.query(query);
    } catch (error) {
      this.logger.error('Error finding stale embeddings:', error);
      return [];
    }
  }

  /**
   * Find reservations that need embeddings but don't have them (optimized query)
   */
  async findMissingEmbeddings(): Promise<any[]> {
    try {
      const query = `
        SELECT 
          r.reservation_id,
          r.LastUpdatedDateTime as review_updated,
          f.updated_at as feedback_updated
        FROM reviews r
        LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
        LEFT JOIN feedback_embeddings fe ON r.reservation_id = fe.reservation_id
        WHERE fe.reservation_id IS NULL
          AND (r.body IS NOT NULL AND r.body != '')
        ORDER BY r.LastUpdatedDateTime DESC
        LIMIT 100
      `;

      return await this.dataSource.query(query);
    } catch (error) {
      this.logger.error('Error finding missing embeddings:', error);
      return [];
    }
  }

  /**
   * Update stale embeddings with optimized batch processing
   */
  async updateStaleEmbeddings(): Promise<{
    updated: number;
    errors: number;
    skipped: number;
  }> {
    let updated = 0;
    let errors = 0;
    const skipped = 0;
    const batchSize = 10; // Process 10 at a time
    const maxConcurrency = 3; // Max 3 concurrent operations

    try {
      this.logger.log('Starting optimized stale embeddings update...');

      // Find stale embeddings
      const staleEmbeddings = await this.findStaleEmbeddings();
      this.logger.log(
        `Found ${staleEmbeddings.length} stale embeddings to update`,
      );

      // Find missing embeddings
      const missingEmbeddings = await this.findMissingEmbeddings();
      this.logger.log(
        `Found ${missingEmbeddings.length} missing embeddings to create`,
      );

      const allReservations = [...staleEmbeddings, ...missingEmbeddings];
      this.logger.log(
        `Total reservations to process: ${allReservations.length}`,
      );

      if (allReservations.length === 0) {
        this.logger.log('No embeddings need updating');
        return { updated, errors, skipped };
      }

      // Process in batches with concurrency control
      for (let i = 0; i < allReservations.length; i += batchSize) {
        const batch = allReservations.slice(i, i + batchSize);
        const batchNumber = Math.floor(i / batchSize) + 1;
        const totalBatches = Math.ceil(allReservations.length / batchSize);

        this.logger.log(
          `Processing batch ${batchNumber}/${totalBatches} (${batch.length} reservations)`,
        );

        // Process batch with concurrency limit
        const batchPromises = batch.map(async (reservation, index) => {
          // Add small delay to spread out API calls
          await new Promise((resolve) => setTimeout(resolve, index * 100));

          try {
            await this.processReviewEmbeddings(reservation.reservation_id);
            updated++;
          } catch (error) {
            errors++;
            this.logger.error(
              `❌ Error processing reservation ${reservation.reservation_id}:`,
              error,
            );
          }
        });

        // Process batch with concurrency control
        const semaphore = new Array(maxConcurrency).fill(null);
        const processWithSemaphore = async (promise: Promise<any>) => {
          const index = semaphore.findIndex((s) => s === null);
          if (index === -1) {
            // Wait for a slot to become available
            await Promise.race(semaphore.filter((s) => s !== null));
            return processWithSemaphore(promise);
          }

          semaphore[index] = promise;
          try {
            await promise;
          } finally {
            semaphore[index] = null;
          }
        };

        await Promise.all(
          batchPromises.map((promise) => processWithSemaphore(promise)),
        );

        // Add delay between batches to avoid overwhelming the system
        if (i + batchSize < allReservations.length) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
      }

      this.logger.log(
        `Embedding update completed: ${updated} updated, ${errors} errors, ${skipped} skipped`,
      );
      return { updated, errors, skipped };
    } catch (error) {
      this.logger.error('Error in updateStaleEmbeddings:', error);
      return { updated, errors, skipped };
    }
  }

  /**
   * Extract categories from combined text and store them
   */
  private async extractCategories(
    reservationId: string,
    combinedText: string,
  ): Promise<void> {
    try {
      // Use the CategoryExtractionService to extract categories
      await this.categoryExtractionService.extractCategories(reservationId);
    } catch (error) {
      this.logger.error(
        `Error extracting categories for ${reservationId}:`,
        error,
      );
    }
  }

  /**
   * Process all reservations with embeddings
   */
  async processAllReservations(
    batchSize: number = 50,
  ): Promise<{ processed: number; errors: number; skipped: number }> {
    let processed = 0;
    let errors = 0;
    const skipped = 0;

    try {
      // Get all reservations that have reviews
      const reservationsQuery = `
        SELECT DISTINCT r.reservation_id
        FROM reviews r
        WHERE r.body IS NOT NULL AND r.body != ''
        ORDER BY r.reservation_id
      `;

      const allReservations = await this.dataSource.query(reservationsQuery);
      this.logger.log(
        `Found ${allReservations.length} reservations to process`,
      );

      // Process in batches
      for (let i = 0; i < allReservations.length; i += batchSize) {
        const batch = allReservations.slice(i, i + batchSize);
        this.logger.log(
          `Processing batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(allReservations.length / batchSize)} (${batch.length} reservations)`,
        );

        // Process batch in parallel (but limit concurrency)
        const batchPromises = batch.map(async (reservation) => {
          try {
            await this.processReviewEmbeddings(reservation.reservation_id);
            processed++;
          } catch (error) {
            errors++;
            this.logger.error(
              `❌ Error processing reservation ${reservation.reservation_id}:`,
              error,
            );
          }
        });

        await Promise.all(batchPromises);

        // Add a small delay between batches to avoid overwhelming the API
        if (i + batchSize < allReservations.length) {
          await new Promise((resolve) => setTimeout(resolve, 1000)); // 1 second delay
        }
      }

      this.logger.log(
        `Bulk processing completed: ${processed} processed, ${errors} errors, ${skipped} skipped`,
      );
      return { processed, errors, skipped };
    } catch (error) {
      this.logger.error('Error in processAllReservations:', error);
      return { processed, errors, skipped };
    }
  }

  /**
   * Process reservations by date range
   */
  async processReservationsByDateRange(
    startDate: string,
    endDate: string,
    batchSize: number = 50,
  ): Promise<{ processed: number; errors: number; skipped: number }> {
    let processed = 0;
    let errors = 0;
    const skipped = 0;

    try {
      // Get reservations within date range
      const reservationsQuery = `
        SELECT DISTINCT r.reservation_id
        FROM reviews r
        WHERE r.body IS NOT NULL 
          AND r.body != ''
          AND r.createdDateTime >= ?
          AND r.createdDateTime <= ?
        ORDER BY r.reservation_id
      `;

      const reservations = await this.dataSource.query(reservationsQuery, [
        startDate,
        endDate,
      ]);
      this.logger.log(
        `Found ${reservations.length} reservations in date range ${startDate} to ${endDate}`,
      );

      // Process in batches
      for (let i = 0; i < reservations.length; i += batchSize) {
        const batch = reservations.slice(i, i + batchSize);
        this.logger.log(
          `Processing batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(reservations.length / batchSize)} (${batch.length} reservations)`,
        );

        const batchPromises = batch.map(async (reservation) => {
          try {
            await this.processReviewEmbeddings(reservation.reservation_id);
            processed++;
          } catch (error) {
            errors++;
            this.logger.error(
              `❌ Error processing reservation ${reservation.reservation_id}:`,
              error,
            );
          }
        });

        await Promise.all(batchPromises);

        if (i + batchSize < reservations.length) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }

      this.logger.log(
        `Date range processing completed: ${processed} processed, ${errors} errors, ${skipped} skipped`,
      );
      return { processed, errors, skipped };
    } catch (error) {
      this.logger.error('Error in processReservationsByDateRange:', error);
      return { processed, errors, skipped };
    }
  }

  /**
   * Debug vector search functionality
   */
  async debugVectorSearch(query: string): Promise<any> {
    try {
      this.logger.log(
        `Starting debug for vector search with query: "${query}"`,
      );

      // 1. Check database state
      const dbStats = await this.getDatabaseStats();

      // 2. Test embedding generation
      const embeddingTest = await this.testEmbeddingGeneration(query);

      // 3. Test vector search with detailed logging
      const searchResults = await this.vectorSearch(query, 5, 0.1); // Lower threshold for debugging

      // 4. Test with different thresholds
      const thresholdTests = [];
      for (const threshold of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const results = await this.vectorSearch(query, 3, threshold);
        thresholdTests.push({
          threshold,
          resultCount: results.length,
          topSimilarity: results.length > 0 ? results[0].similarity : 0,
        });
      }

      return {
        query,
        database_stats: dbStats,
        embedding_test: embeddingTest,
        search_results: {
          count: searchResults.length,
          results: searchResults.map((r) => ({
            reservation_id: r.reservation_id,
            similarity: r.similarity,
            has_content: !!r.combined_text_content,
            content_preview: r.combined_text_content?.substring(0, 100) + '...',
          })),
        },
        threshold_tests: thresholdTests,
        recommendations: this.generateDebugRecommendations(
          dbStats,
          embeddingTest,
          searchResults,
        ),
      };
    } catch (error) {
      this.logger.error('Error in debugVectorSearch:', error);
      return {
        error: error.message,
        query,
        database_stats: null,
        embedding_test: null,
        search_results: { count: 0, results: [] },
        threshold_tests: [],
        recommendations: ['Check error logs for details'],
      };
    }
  }

  /**
   * Get database statistics for debugging
   */
  private async getDatabaseStats(): Promise<any> {
    try {
      const queries = [
        'SELECT COUNT(*) as total_embeddings FROM feedback_embeddings',
        'SELECT COUNT(*) as non_null_embeddings FROM feedback_embeddings WHERE embedding_vector IS NOT NULL',
        'SELECT COUNT(*) as total_reviews FROM reviews WHERE body IS NOT NULL AND body != ""',
        'SELECT COUNT(*) as total_feedback FROM feedback WHERE additional_thoughts IS NOT NULL AND additional_thoughts != ""',
        'SELECT AVG(LENGTH(embedding_vector)) as avg_embedding_length FROM feedback_embeddings WHERE embedding_vector IS NOT NULL',
        'SELECT MIN(created_at) as oldest_embedding, MAX(created_at) as newest_embedding FROM feedback_embeddings',
      ];

      const results = await Promise.all(
        queries.map((q) => this.dataSource.query(q)),
      );

      return {
        total_embeddings: results[0][0]?.total_embeddings || 0,
        non_null_embeddings: results[1][0]?.non_null_embeddings || 0,
        total_reviews: results[2][0]?.total_reviews || 0,
        total_feedback: results[3][0]?.total_feedback || 0,
        avg_embedding_length: results[4][0]?.avg_embedding_length || 0,
        oldest_embedding: results[5][0]?.oldest_embedding,
        newest_embedding: results[5][0]?.newest_embedding,
      };
    } catch (error) {
      this.logger.error('Error getting database stats:', error);
      return { error: error.message };
    }
  }

  /**
   * Test embedding generation
   */
  private async testEmbeddingGeneration(text: string): Promise<any> {
    try {
      const embedding = await this.generateEmbedding(text);
      return {
        success: true,
        dimensions: embedding.length,
        first_few_values: embedding.slice(0, 5),
        is_valid:
          Array.isArray(embedding) &&
          embedding.length > 0 &&
          typeof embedding[0] === 'number',
      };
    } catch (error) {
      this.logger.error('Error testing embedding generation:', error);
      return {
        success: false,
        error: error.message,
        dimensions: 0,
        first_few_values: [],
        is_valid: false,
      };
    }
  }

  /**
   * Generate debug recommendations
   */
  private generateDebugRecommendations(
    dbStats: any,
    embeddingTest: any,
    searchResults: any[],
  ): string[] {
    const recommendations = [];

    if (dbStats.total_embeddings === 0) {
      recommendations.push(
        'No embeddings found in database. Run POST /embeddings/process-all to generate embeddings.',
      );
    } else if (dbStats.non_null_embeddings === 0) {
      recommendations.push(
        'All embeddings are null. Check embedding generation process.',
      );
    } else if (dbStats.non_null_embeddings < dbStats.total_reviews) {
      recommendations.push(
        `Only ${dbStats.non_null_embeddings} embeddings for ${dbStats.total_reviews} reviews. Consider running embedding generation.`,
      );
    }

    if (!embeddingTest.success) {
      recommendations.push(
        'Embedding generation failed. Check OpenAI API key and configuration.',
      );
    } else if (!embeddingTest.is_valid) {
      recommendations.push(
        'Generated embedding is invalid. Check embedding model configuration.',
      );
    }

    if (searchResults.length === 0) {
      recommendations.push(
        'No search results found. Try lowering the similarity threshold or check if embeddings are properly stored.',
      );
    } else if (searchResults.length < 3) {
      recommendations.push(
        'Very few search results. Consider lowering the similarity threshold or generating more embeddings.',
      );
    }

    if (recommendations.length === 0) {
      recommendations.push('Vector search appears to be working correctly.');
    }

    return recommendations;
  }

  /**
   * Get update status and statistics
   */
  async getUpdateStatus(): Promise<any> {
    try {
      const queries = [
        'SELECT COUNT(*) as total_embeddings FROM feedback_embeddings',
        'SELECT COUNT(*) as stale_embeddings FROM feedback_embeddings fe LEFT JOIN reviews r ON fe.reservation_id = r.reservation_id LEFT JOIN feedback f ON fe.reservation_id = f.reservation_id WHERE fe.updated_at < GREATEST(COALESCE(r.LastUpdatedDateTime, "1900-01-01"), COALESCE(f.updated_at, "1900-01-01"))',
        'SELECT COUNT(*) as missing_embeddings FROM reviews r LEFT JOIN feedback_embeddings fe ON r.reservation_id = fe.reservation_id WHERE fe.reservation_id IS NULL AND (r.body IS NOT NULL AND r.body != "")',
        'SELECT COUNT(*) as total_reviews FROM reviews WHERE body IS NOT NULL AND body != ""',
        'SELECT MIN(created_at) as oldest_embedding, MAX(created_at) as newest_embedding FROM feedback_embeddings',
      ];

      const results = await Promise.all(
        queries.map((q) => this.dataSource.query(q)),
      );

      const totalEmbeddings = results[0][0]?.total_embeddings || 0;
      const staleEmbeddings = results[1][0]?.stale_embeddings || 0;
      const missingEmbeddings = results[2][0]?.missing_embeddings || 0;
      const totalReviews = results[3][0]?.total_reviews || 0;
      const oldestEmbedding = results[4][0]?.oldest_embedding;
      const newestEmbedding = results[4][0]?.newest_embedding;

      const coverage =
        totalReviews > 0
          ? ((totalEmbeddings / totalReviews) * 100).toFixed(1)
          : 0;
      const needsUpdate = staleEmbeddings + missingEmbeddings;

      return {
        summary: {
          total_embeddings: totalEmbeddings,
          stale_embeddings: staleEmbeddings,
          missing_embeddings: missingEmbeddings,
          total_reviews: totalReviews,
          coverage_percentage: `${coverage}%`,
          needs_update: needsUpdate,
        },
        timestamps: {
          oldest_embedding: oldestEmbedding,
          newest_embedding: newestEmbedding,
        },
        recommendations: this.generateStatusRecommendations(
          totalEmbeddings,
          staleEmbeddings,
          missingEmbeddings,
          totalReviews,
        ),
      };
    } catch (error) {
      this.logger.error('Error getting update status:', error);
      return { error: error.message };
    }
  }

  /**
   * Generate status recommendations
   */
  private generateStatusRecommendations(
    totalEmbeddings: number,
    staleEmbeddings: number,
    missingEmbeddings: number,
    totalReviews: number,
  ): string[] {
    const recommendations = [];

    if (totalEmbeddings === 0) {
      recommendations.push(
        'No embeddings found. Run POST /embeddings/process-all to generate initial embeddings.',
      );
    } else if (missingEmbeddings > 0) {
      recommendations.push(
        `${missingEmbeddings} reviews need embeddings. Consider running POST /embeddings/process-all.`,
      );
    }

    if (staleEmbeddings > 0) {
      recommendations.push(
        `${staleEmbeddings} embeddings are stale and need updating. Run POST /embeddings/update-stale.`,
      );
    }

    if (
      totalEmbeddings > 0 &&
      staleEmbeddings === 0 &&
      missingEmbeddings === 0
    ) {
      recommendations.push('All embeddings are up to date. No action needed.');
    }

    return recommendations;
  }

  /**
   * Check and fix corrupted embedding vectors
   */
  async checkAndFixCorruptedEmbeddings(): Promise<{
    checked: number;
    fixed: number;
    errors: number;
  }> {
    let checked = 0;
    let fixed = 0;
    let errors = 0;

    try {
      // Get all embedding vectors to check
      const query = `
        SELECT reservation_id, embedding_vector, created_at
        FROM feedback_embeddings
        WHERE embedding_vector IS NOT NULL
        ORDER BY created_at DESC
        LIMIT 100
      `;

      const results = await this.dataSource.query(query);
      this.logger.log(
        `Checking ${results.length} embedding vectors for corruption`,
      );

      for (const result of results) {
        checked++;
        try {
          let isValid = false;

          if (typeof result.embedding_vector === 'string') {
            const parsed = JSON.parse(result.embedding_vector);
            isValid =
              Array.isArray(parsed) &&
              parsed.length > 0 &&
              typeof parsed[0] === 'number';
          } else if (Array.isArray(result.embedding_vector)) {
            isValid =
              result.embedding_vector.length > 0 &&
              typeof result.embedding_vector[0] === 'number';
          }

          if (!isValid) {
            this.logger.warn(
              `Corrupted embedding found for reservation ${result.reservation_id}, regenerating...`,
            );

            // Regenerate embedding for this reservation
            await this.processReviewEmbeddings(result.reservation_id);
            fixed++;
          }
        } catch (error) {
          this.logger.error(
            `Error checking embedding for reservation ${result.reservation_id}:`,
            error,
          );
          errors++;
        }
      }

      this.logger.log(
        `Embedding check completed: ${checked} checked, ${fixed} fixed, ${errors} errors`,
      );
      return { checked, fixed, errors };
    } catch (error) {
      this.logger.error('Error in checkAndFixCorruptedEmbeddings:', error);
      return { checked, fixed, errors };
    }
  }

  /**
   * Cron job for AI reviews and feedback analysis
   * Runs every 6 hours to process new reviews and feedback
   */
  @Cron(CronExpression.EVERY_6_HOURS, {
    name: 'AI Reviews and Feedback Analysis',
    timeZone: 'UTC',
  })
  async aiReviewsAndFeedbackAnalysisCron() {
    const startTime = Date.now();
    this.logger.log('Starting AI reviews and feedback analysis...');

    try {
      // Process new reviews and update stale embeddings in parallel
      const [newReviewsResult, staleEmbeddingsResult] = await Promise.all([
        this.processNewReviewsAnalysis(),
        this.updateStaleEmbeddings(),
      ]);

      // Extract categories for new embeddings
      const categoriesResult = await this.extractCategoriesForNewEmbeddings();

      // Generate analysis only if we have recent data
      const analysisResult =
        newReviewsResult.processed > 0 || staleEmbeddingsResult.updated > 0
          ? await this.generateComprehensiveAnalysis()
          : { generated: 0, errors: 0 };

      const duration = Math.round((Date.now() - startTime) / 1000);
      this.logger.log(
        `AI analysis completed in ${duration}s - Reviews: ${newReviewsResult.processed}, Updated: ${staleEmbeddingsResult.updated}, Categories: ${categoriesResult.extracted}`,
      );
    } catch (error) {
      this.logger.error('AI analysis cron failed:', error);
    }
  }

  /**
   * Process new reviews that need AI analysis and embeddings
   */
  private async processNewReviewsAnalysis(): Promise<{
    processed: number;
    errors: number;
  }> {
    let processed = 0;
    let errors = 0;

    try {
      const query = `
        SELECT r.reservation_id
        FROM reviews r
        LEFT JOIN feedback_embeddings fe ON r.reservation_id = fe.reservation_id
        WHERE r.body IS NOT NULL 
          AND r.body != ''
          AND fe.reservation_id IS NULL
          AND r.createdDateTime >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
        ORDER BY r.createdDateTime DESC
        LIMIT 20
      `;

      const newReviews = await this.dataSource.query(query);

      if (newReviews.length === 0) {
        return { processed, errors };
      }

      // Process in batches of 5 for better performance
      const batchSize = 5;
      for (let i = 0; i < newReviews.length; i += batchSize) {
        const batch = newReviews.slice(i, i + batchSize);

        await Promise.all(
          batch.map(async (review) => {
            try {
              await this.processReviewEmbeddings(review.reservation_id);
              processed++;
            } catch (error) {
              errors++;
              this.logger.warn(
                `Failed to process review ${review.reservation_id}: ${error.message}`,
              );
            }
          }),
        );
      }

      return { processed, errors };
    } catch (error) {
      this.logger.error('Error processing new reviews:', error);
      return { processed, errors };
    }
  }

  /**
   * Extract categories for new embeddings
   */
  private async extractCategoriesForNewEmbeddings(): Promise<{
    extracted: number;
    errors: number;
  }> {
    let extracted = 0;
    let errors = 0;

    try {
      const query = `
        SELECT fe.reservation_id
        FROM feedback_embeddings fe
        WHERE fe.created_at >= DATE_SUB(NOW(), INTERVAL 6 HOUR)
        ORDER BY fe.created_at DESC
        LIMIT 15
      `;

      const newEmbeddings = await this.dataSource.query(query);

      if (newEmbeddings.length === 0) {
        return { extracted, errors };
      }

      // Process in batches
      const batchSize = 3;
      for (let i = 0; i < newEmbeddings.length; i += batchSize) {
        const batch = newEmbeddings.slice(i, i + batchSize);

        await Promise.all(
          batch.map(async (embedding) => {
            try {
              await this.categoryExtractionService.extractCategories(
                embedding.reservation_id,
              );
              extracted++;
            } catch (error) {
              errors++;
              this.logger.warn(
                `Failed to extract categories for ${embedding.reservation_id}: ${error.message}`,
              );
            }
          }),
        );
      }

      return { extracted, errors };
    } catch (error) {
      this.logger.error('Error extracting categories:', error);
      return { extracted, errors };
    }
  }

  /**
   * Generate comprehensive analysis of recent feedback
   */
  private async generateComprehensiveAnalysis(): Promise<{
    generated: number;
    errors: number;
  }> {
    try {
      const query = `
        SELECT fe.combined_text_content, r.overall
        FROM feedback_embeddings fe
        LEFT JOIN reviews r ON fe.reservation_id = r.reservation_id
        WHERE fe.created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
          AND fe.combined_text_content IS NOT NULL
        ORDER BY fe.created_at DESC
        LIMIT 20
      `;

      const recentFeedback = await this.dataSource.query(query);

      if (recentFeedback.length < 5) {
        return { generated: 0, errors: 0 };
      }

      await this.generateTrendAnalysis(recentFeedback);
      return { generated: 1, errors: 0 };
    } catch (error) {
      this.logger.error('Error generating analysis:', error);
      return { generated: 0, errors: 1 };
    }
  }

  /**
   * Generate AI-powered trend analysis
   */
  private async generateTrendAnalysis(feedbackData: any[]): Promise<void> {
    try {
      const sampleTexts = feedbackData
        .slice(0, 8)
        .map((f) => f.combined_text_content)
        .join('\n\n---\n\n');

      const prompt = `Analyze recent guest feedback and return JSON with: positive_themes, negative_themes, keywords, sentiment_trend, recommendations.

${sampleTexts}`;

      const response = await this.openai.chat.completions.create({
        model: 'gpt-4',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
      });

      const analysis = JSON.parse(
        response.choices[0]?.message?.content || '{}',
      );
      this.logger.log(
        `Trend analysis: ${analysis.positive_themes?.length || 0} positive, ${analysis.negative_themes?.length || 0} negative themes`,
      );
    } catch (error) {
      this.logger.warn('Failed to generate trend analysis:', error.message);
    }
  }

  /**
   * Test similarity between a question and a specific reservation
   */
  async testSimilarityWithReservation(
    question: string,
    reservationId: string,
  ): Promise<any> {
    try {
      this.logger.log(
        `Testing similarity between question "${question}" and reservation ${reservationId}`,
      );

      // Generate embedding for the question (using same normalization as vector search)
      const normalizedQuestion = this.normalizeTextForEmbedding(question);
      const questionEmbedding =
        await this.generateEmbedding(normalizedQuestion);

      if (questionEmbedding.length === 0) {
        return {
          success: false,
          error: 'Failed to generate question embedding',
          similarity: 0,
          reservationId,
          question,
        };
      }

      // Get the reservation's embedding from database
      const query = `
        SELECT 
          fe.reservation_id,
          fe.embedding_vector,
          fe.combined_text_content,
          r.body,
          r.private_feedback,
          r.title,
          f.additional_thoughts
        FROM feedback_embeddings fe
        LEFT JOIN reviews r ON fe.reservation_id = r.reservation_id
        LEFT JOIN feedback f ON fe.reservation_id = f.reservation_id
        WHERE fe.reservation_id = ?
      `;

      const results = await this.dataSource.query(query, [reservationId]);

      if (results.length === 0) {
        return {
          success: false,
          error: `No embedding found for reservation ${reservationId}`,
          similarity: 0,
          reservationId,
          question,
        };
      }

      const reservationData = results[0];

      // Parse the stored embedding
      let storedEmbedding;
      if (typeof reservationData.embedding_vector === 'string') {
        storedEmbedding = JSON.parse(reservationData.embedding_vector);
      } else if (Array.isArray(reservationData.embedding_vector)) {
        storedEmbedding = reservationData.embedding_vector;
      } else {
        return {
          success: false,
          error: `Invalid embedding format for reservation ${reservationId}`,
          similarity: 0,
          reservationId,
          question,
        };
      }

      // Calculate cosine similarity
      const similarity = this.cosineSimilarity(
        questionEmbedding,
        storedEmbedding,
      );

      // Check if the reservation content contains keywords from the question
      const questionKeywords = this.extractKeywordsFromQuestion(question);
      const contentFields = [
        reservationData.body,
        reservationData.private_feedback,
        reservationData.title,
        reservationData.additional_thoughts,
        reservationData.combined_text_content,
      ].filter((field) => field && typeof field === 'string');

      const combinedContent = contentFields.join(' ').toLowerCase();
      const keywordMatches = questionKeywords.filter((keyword) =>
        combinedContent.includes(keyword.toLowerCase()),
      );

      this.logger.log(
        `Similarity test result: ${reservationId} -> ${similarity.toFixed(4)} (keywords matched: ${keywordMatches.length}/${questionKeywords.length})`,
      );

      return {
        success: true,
        similarity: similarity,
        similarityPercentage: (similarity * 100).toFixed(2),
        reservationId,
        question,
        normalizedQuestion,
        questionKeywords,
        keywordMatches,
        contentPreview: combinedContent.substring(0, 200) + '...',
        embeddingDimensions: {
          question: questionEmbedding.length,
          reservation: storedEmbedding.length,
        },
        qualityAssessment: this.assessSimilarityQuality(
          similarity,
          keywordMatches.length,
          questionKeywords.length,
        ),
      };
    } catch (error) {
      this.logger.error(
        `Error testing similarity for reservation ${reservationId}:`,
        error,
      );
      return {
        success: false,
        error: error.message,
        similarity: 0,
        reservationId,
        question,
      };
    }
  }

  /**
   * Extract keywords from question for testing
   */
  private extractKeywordsFromQuestion(question: string): string[] {
    const stopWords = new Set([
      'the',
      'a',
      'an',
      'and',
      'or',
      'but',
      'in',
      'on',
      'at',
      'to',
      'for',
      'of',
      'with',
      'by',
      'is',
      'are',
      'was',
      'were',
      'be',
      'been',
      'being',
      'have',
      'has',
      'had',
      'do',
      'does',
      'did',
      'will',
      'would',
      'could',
      'should',
      'may',
      'might',
      'must',
      'can',
      'this',
      'that',
      'these',
      'those',
      'any',
      'some',
      'what',
      'how',
      'when',
      'where',
      'why',
      'who',
    ]);

    return question
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 2 && !stopWords.has(word))
      .slice(0, 10); // Get more keywords for testing
  }

  /**
   * Assess the quality of similarity score
   */
  private assessSimilarityQuality(
    similarity: number,
    keywordMatches: number,
    totalKeywords: number,
  ): string {
    if (similarity >= 0.7) {
      return 'Excellent - Very high semantic similarity';
    } else if (similarity >= 0.5) {
      return 'Good - Strong semantic similarity';
    } else if (similarity >= 0.3) {
      return 'Moderate - Some semantic similarity';
    } else if (similarity >= 0.1) {
      return 'Low - Weak semantic similarity';
    } else {
      return 'Very Low - Minimal semantic similarity';
    }
  }

  /**
   * Regenerate embedding for a specific reservation
   */
  async regenerateEmbeddingForReservation(
    reservationId: string,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      this.logger.log(
        `Regenerating embedding for reservation ${reservationId}...`,
      );

      // Process the specific reservation with improved pipeline
      await this.processReviewEmbeddings(reservationId);

      this.logger.log(
        `Successfully regenerated embedding for reservation ${reservationId}`,
      );
      return { success: true };
    } catch (error) {
      this.logger.error(
        `Error regenerating embedding for reservation ${reservationId}:`,
        error,
      );
      return { success: false, error: error.message };
    }
  }

  /**
   * Regenerate embeddings with improved pipeline for better similarity scores
   */
  async regenerateEmbeddingsWithImprovedPipeline(
    limit: number = 50,
  ): Promise<{ processed: number; errors: number }> {
    let processed = 0;
    let errors = 0;

    try {
      this.logger.log(
        'Starting embedding regeneration with improved pipeline...',
      );

      // Get reservations that have embeddings
      const query = `
        SELECT fe.reservation_id, fe.created_at
        FROM feedback_embeddings fe
        WHERE fe.embedding_vector IS NOT NULL
        ORDER BY fe.created_at DESC
        LIMIT ${limit}
      `;

      const reservations = await this.dataSource.query(query);
      this.logger.log(`Found ${reservations.length} embeddings to regenerate`);

      for (const reservation of reservations) {
        try {
          // Regenerate embedding with improved text preprocessing
          await this.processReviewEmbeddings(reservation.reservation_id);
          processed++;

          if (processed % 10 === 0) {
            this.logger.log(
              `Regenerated ${processed}/${reservations.length} embeddings`,
            );
          }
        } catch (error) {
          errors++;
          this.logger.error(
            `Error regenerating embedding for ${reservation.reservation_id}:`,
            error,
          );
        }
      }

      this.logger.log(
        `Embedding regeneration completed: ${processed} processed, ${errors} errors`,
      );
      return { processed, errors };
    } catch (error) {
      this.logger.error(
        'Error in regenerateEmbeddingsWithImprovedPipeline:',
        error,
      );
      return { processed, errors };
    }
  }

  /**
   * Test MongoDB integration for a specific reservation
   */
  async testMongodbIntegration(reservationId: string): Promise<any> {
    try {
      // Get MongoDB summaries
      const summaries =
        await this.mongodbIntegrationService.getSummariesForReservation(
          reservationId,
        );

      // Get existing embedding data
      const embeddingQuery = `
        SELECT 
          fe.reservation_id,
          fe.combined_text_content,
          fe.extracted_themes,
          fe.extracted_keywords,
          fe.extracted_topics,
          fe.created_at,
          fe.updated_at
        FROM feedback_embeddings fe
        WHERE fe.reservation_id = ?
      `;

      const embeddingData = await this.dataSource.query(embeddingQuery, [
        reservationId,
      ]);

      return {
        reservation_id: reservationId,
        mongodb_summaries: {
          count: summaries.length,
          summaries: summaries.map((s) => ({
            id: s._id,
            summary: s.summary?.substring(0, 200) + '...', // Truncate for display
            short_summary: s.short_summary?.substring(0, 100) + '...',
            created_at: s.created_at,
            updated_at: s.updated_at,
          })),
        },
        existing_embedding:
          embeddingData.length > 0
            ? {
                has_embedding: true,
                text_length:
                  embeddingData[0].combined_text_content?.length || 0,
                themes: embeddingData[0].extracted_themes,
                keywords: embeddingData[0].extracted_keywords,
                topics: embeddingData[0].extracted_topics,
                created_at: embeddingData[0].created_at,
                updated_at: embeddingData[0].updated_at,
              }
            : {
                has_embedding: false,
              },
        integration_status: {
          summaries_available: summaries.length > 0,
          embedding_exists: embeddingData.length > 0,
          ready_for_processing: true,
        },
      };
    } catch (error) {
      this.logger.error(
        `Error testing MongoDB integration for reservation ${reservationId}:`,
        error,
      );
      throw error;
    }
  }
}
