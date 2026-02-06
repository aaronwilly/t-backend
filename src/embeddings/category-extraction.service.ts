import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import OpenAI from 'openai';

@Injectable()
export class CategoryExtractionService {
  private readonly logger = new Logger(CategoryExtractionService.name);
  private openai: OpenAI;

  constructor(@InjectDataSource() private dataSource: DataSource) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  /**
   * Extract categories from review and feedback text
   */
  async extractCategories(reservationId: string): Promise<void> {
    try {
      // Get combined review and feedback data
      const dataQuery = `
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
          f.cleanliness
        FROM reviews r
        LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
        WHERE r.reservation_id = ?
      `;

      const data = await this.dataSource.query(dataQuery, [reservationId]);

      if (!data.length) {
        this.logger.warn(`No data found for reservation ${reservationId}`);
        return;
      }

      const reviewData = data[0];
      const combinedText = this.createCombinedText(reviewData);

      if (!combinedText.trim()) {
        this.logger.warn(
          `No text content found for reservation ${reservationId}`,
        );
        return;
      }

      // Extract categories using AI
      const categories = await this.extractCategoriesWithAI(combinedText);

      // Store categories in database
      await this.storeCategories(reservationId, categories);

      this.logger.log(
        `Extracted ${categories.length} categories for reservation ${reservationId}`,
      );
    } catch (error) {
      this.logger.error(
        `Error extracting categories for ${reservationId}:`,
        error,
      );
    }
  }

  /**
   * Extract categories using OpenAI
   */
  private async extractCategoriesWithAI(text: string): Promise<any[]> {
    try {
      const prompt = `
        Analyze the following guest feedback and extract key categories. 
        For each category, determine if it's positive, negative, or neutral.
        Focus on common hospitality themes like cleanliness, communication, location, value, amenities, check-in process, etc.

        Text: "${text}"

        Return a JSON array of objects with this structure:
        [
          {
            "category": "cleanliness",
            "sentiment": "positive",
            "confidence": 0.85,
            "description": "Guest praised the cleanliness of the apartment"
          }
        ]

        Only return the JSON array, no other text.
      `;

      const response = await this.openai.chat.completions.create({
        model: 'gpt-4',
        messages: [
          {
            role: 'system',
            content:
              'You are an expert at analyzing hospitality feedback and extracting meaningful categories. Always respond with valid JSON only.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.3,
        max_tokens: 1000,
      });

      const content = response.choices[0].message.content;
      const categories = JSON.parse(content);

      return Array.isArray(categories) ? categories : [];
    } catch (error) {
      this.logger.error('Error extracting categories with AI:', error);
      return [];
    }
  }

  /**
   * Create combined text for analysis
   */
  private createCombinedText(data: any): string {
    const parts = [];

    if (data.body) parts.push(`Review: ${data.body}`);
    if (data.private_feedback)
      parts.push(`Private Feedback: ${data.private_feedback}`);
    if (data.title) parts.push(`Title: ${data.title}`);
    if (data.additional_thoughts)
      parts.push(`Additional Thoughts: ${data.additional_thoughts}`);

    // Add numerical context
    const ratings = [];
    if (data.communication)
      ratings.push(`Communication: ${data.communication}/5`);
    if (data.roomCleanliness)
      ratings.push(`Room Cleanliness: ${data.roomCleanliness}/5`);
    if (data.value) ratings.push(`Value: ${data.value}/5`);
    if (data.location) ratings.push(`Location: ${data.location}/5`);
    if (data.facilities) ratings.push(`Facilities: ${data.facilities}/5`);
    if (data.checkin) ratings.push(`Check-in: ${data.checkin}/5`);
    if (data.accuracy) ratings.push(`Accuracy: ${data.accuracy}/5`);
    if (data.overall_stay) ratings.push(`Overall Stay: ${data.overall_stay}/5`);
    if (data.cleanliness) ratings.push(`Cleanliness: ${data.cleanliness}/5`);

    if (ratings.length > 0) {
      parts.push(`Ratings: ${ratings.join(', ')}`);
    }

    return parts.join('\n\n');
  }

  /**
   * Store extracted categories in the feedback_embeddings table
   */
  private async storeCategories(
    reservationId: string,
    categories: any[],
  ): Promise<void> {
    // Update the feedback_embeddings table with extracted topics
    await this.dataSource.query(
      `
      UPDATE feedback_embeddings 
      SET extracted_topics = ? 
      WHERE reservation_id = ?
    `,
      [JSON.stringify(categories), reservationId],
    );
  }

  /**
   * Get categories for a reservation
   */
  async getCategories(reservationId: string): Promise<any[]> {
    const query = `
      SELECT 
        extracted_topics
      FROM feedback_embeddings
      WHERE reservation_id = ?
    `;

    const result = await this.dataSource.query(query, [reservationId]);

    if (result.length === 0 || !result[0].extracted_topics) {
      return [];
    }

    const extractedTopics = result[0].extracted_topics;

    // Handle both JSON string and already parsed object
    if (typeof extractedTopics === 'string') {
      try {
        return JSON.parse(extractedTopics);
      } catch (error) {
        this.logger.error(
          `Error parsing extracted_topics JSON for reservation ${reservationId}:`,
          error,
        );
        return [];
      }
    } else if (Array.isArray(extractedTopics)) {
      return extractedTopics;
    } else if (typeof extractedTopics === 'object') {
      return [extractedTopics];
    }

    return [];
  }
}
