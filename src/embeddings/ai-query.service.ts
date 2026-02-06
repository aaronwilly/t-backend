import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import OpenAI from 'openai';
import { EmbeddingsService } from './embeddings.service';

export interface QueryFilters {
  building?: string;
  city?: string;
  channelName?: string;
  published?: boolean;
  minOverall?: number;
  maxOverall?: number;
  dateFrom?: string;
  dateTo?: string;
}

export interface AIQueryResult {
  answer: string;
  sources: any[];
  confidence: number;
  query_type: 'vector_search' | 'full_context' | 'filtered_search';
  total_results: number;
}

@Injectable()
export class AIQueryService {
  private readonly logger = new Logger(AIQueryService.name);
  private openai: OpenAI;

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private embeddingsService: EmbeddingsService,
  ) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  /**
   * Process natural language query about feedback
   */
  async processQuery(
    question: string,
    filters: QueryFilters = {},
    threshold: number = 0.2,
  ): Promise<AIQueryResult> {
    try {
      // Sanitize filters to prevent JSON parsing issues
      const sanitizedFilters = this.sanitizeFilters(filters);

      // First, determine if we should use vector search or full context
      const shouldUseVectorSearch = await this.shouldUseVectorSearch(
        sanitizedFilters,
        50,
      );

      let contextData: any[];
      let queryType: 'vector_search' | 'full_context' | 'filtered_search';

      if (shouldUseVectorSearch) {
        // Use vector search for large datasets (score-based)
        try {
          contextData = await this.performVectorSearch(
            question,
            sanitizedFilters,
            threshold,
          );
          queryType = 'vector_search';
        } catch (vectorError) {
          this.logger.error(
            'Vector search failed, falling back to filtered search:',
            vectorError,
          );
          contextData = await this.performFilteredSearch(sanitizedFilters, 50);
          queryType = 'filtered_search';
        }
      } else {
        // Use filtered search for smaller datasets
        contextData = await this.performFilteredSearch(sanitizedFilters, 50);
        queryType = 'filtered_search';
      }

      if (contextData.length === 0) {
        return {
          answer:
            "I couldn't find any relevant feedback data based on your query and filters.",
          sources: [],
          confidence: 0,
          query_type: queryType,
          total_results: 0,
        };
      }

      // Cap context data for AI response due to token limits
      const maxContextForAI = 15; // Limit for AI prompt to avoid token issues
      const contextForAI = contextData.slice(0, maxContextForAI);

      this.logger.log(
        `Using ${contextForAI.length} results for AI response (capped from ${contextData.length} total results)`,
      );

      // Generate AI response based on capped context
      const response = await this.generateAIResponse(
        question,
        contextForAI,
        sanitizedFilters,
      );

      return {
        answer: response.answer,
        sources: this.formatSources(contextData), // Show ALL results above threshold
        confidence: response.confidence,
        query_type: queryType,
        total_results: contextData.length,
      };
    } catch (error) {
      this.logger.error('Error processing AI query:', error);
      return {
        answer:
          'I encountered an error while processing your query. Please try again.',
        sources: [],
        confidence: 0,
        query_type: 'filtered_search',
        total_results: 0,
      };
    }
  }

  /**
   * Determine if vector search should be used based on filter scope
   * ALWAYS use vector search for semantic queries, then apply filters to results
   */
  private async shouldUseVectorSearch(
    filters: QueryFilters,
    limit: number,
  ): Promise<boolean> {
    // Always use vector search for semantic queries
    // Filters will be applied to the vector search results
    return true;
  }

  /**
   * Check if filters are specific enough to narrow down results
   */
  private hasSpecificFilters(filters: QueryFilters): boolean {
    return !!(
      filters.building ||
      filters.city ||
      filters.channelName ||
      filters.published !== undefined ||
      filters.minOverall !== undefined ||
      filters.maxOverall !== undefined ||
      filters.dateFrom ||
      filters.dateTo
    );
  }

  /**
   * Perform vector search for similar feedback
   */
  private async performVectorSearch(
    question: string,
    filters: QueryFilters,
    threshold: number = 0.2,
  ): Promise<any[]> {
    this.logger.log(
      `Performing vector search for: "${question}" with threshold: ${threshold}`,
    );

    // Normalize the query text for better semantic matching
    const normalizedQuestion = this.normalizeQueryText(question);
    this.logger.log(`Normalized query: "${normalizedQuestion}"`);

    try {
      // Get vector search results from embeddings service (score-based)
      const vectorResults = await this.embeddingsService.vectorSearch(
        normalizedQuestion,
        threshold,
        200, // Max results to prevent excessive data
      );

      this.logger.log(
        `Vector search returned ${vectorResults.length} results above threshold ${threshold}`,
      );

      // Apply relevance filtering to ensure results are related to the question
      const relevantResults = this.filterRelevantResults(
        vectorResults,
        normalizedQuestion,
      );

      // Apply additional filters if specified
      let filteredResults = relevantResults;

      if (
        filters.building ||
        filters.city ||
        filters.channelName ||
        filters.published !== undefined ||
        filters.minOverall !== undefined ||
        filters.maxOverall !== undefined ||
        filters.dateFrom ||
        filters.dateTo
      ) {
        try {
          filteredResults = this.applyAdditionalFilters(
            relevantResults,
            filters,
          );
        } catch (filterError) {
          this.logger.error('Error applying additional filters:', filterError);
          filteredResults = relevantResults;
        }
      }

      // Sort by similarity score (highest first)
      filteredResults.sort((a, b) => (b.similarity || 0) - (a.similarity || 0));

      this.logger.log(
        `Final filtered results: ${filteredResults.length} (sorted by score)`,
      );

      return filteredResults;
    } catch (error) {
      this.logger.error('Vector search failed:', error);
      // Fallback to text-based search if vector search fails
      return this.performTextBasedSearch(question, filters, 50);
    }
  }

  /**
   * Normalize query text for better semantic matching
   */
  private normalizeQueryText(text: string): string {
    if (!text) return '';

    return text
      .toLowerCase()
      .replace(/\s+/g, ' ') // Normalize whitespace
      .replace(/[^\w\s.,!?-]/g, '') // Remove special characters except basic punctuation
      .trim();
  }

  /**
   * Perform filtered search without vector search
   */
  private async performFilteredSearch(
    filters: QueryFilters,
    limit: number,
  ): Promise<any[]> {
    const searchQuery = `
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
        res.channel_name,
        ma.multi_building as building_name,
        ma.city
      FROM reviews r
      LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
      LEFT JOIN reservations res ON r.reservation_id = res.reservation_id
      LEFT JOIN multiunit_attributes ma ON res.multiunit_id = ma.multiunit_id
      ${this.buildWhereClause(filters)}
      ORDER BY r.createdDateTime DESC
      LIMIT ?
    `;

    const whereParams = this.buildWhereParams(filters);
    return this.dataSource.query(searchQuery, [...whereParams, limit]);
  }

  /**
   * Generate AI response based on context data
   */
  private async generateAIResponse(
    question: string,
    contextData: any[],
    filters: QueryFilters,
  ): Promise<{ answer: string; confidence: number }> {
    try {
      // Prepare context from the data
      const contextText = this.prepareContextText(contextData, filters);

      const prompt = `
        You are an expert hospitality analyst. You must carefully read and analyze the following guest feedback data to answer the user's question.
        
        User Question: "${question}"
        
        Applied Filters: ${this.formatFilters(filters)}
        
        Feedback Data:
        ${contextText}
        
        CRITICAL INSTRUCTIONS:
        1. Read the feedback data carefully and identify ALL relevant information that relates to the question
        2. If the data contains information that directly answers the question, state it clearly
        3. If the data contradicts your initial assessment, acknowledge the contradiction
        4. Quote specific examples from the data to support your analysis
        5. If there are multiple instances of the same issue, mention the frequency
        6. Do NOT make claims that contradict the actual data provided
        
        IMPORTANT: Only base your answer on the information explicitly provided in the feedback data above. Do not make assumptions or ignore contradictory evidence.
        
        Format your response in a clear, professional manner suitable for business analysis.
      `;

      const response = await this.openai.chat.completions.create({
        model: 'gpt-4',
        messages: [
          {
            role: 'system',
            content:
              'You are an expert hospitality analyst who provides accurate, data-driven insights from guest feedback. You must carefully read and analyze all provided data before answering questions. Never contradict or ignore information explicitly stated in the feedback data.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.3,
        max_tokens: 1500,
      });

      const answer = response.choices[0].message.content;

      // Validate that the answer doesn't contradict the source data
      const validatedAnswer = this.validateAnswerAgainstData(
        answer,
        contextData,
        question,
      );

      // Calculate confidence based on data quality and relevance
      const confidence = this.calculateConfidence(contextData, question);

      return { answer: validatedAnswer, confidence };
    } catch (error) {
      this.logger.error('Error generating AI response:', error);
      return {
        answer:
          'I encountered an error while generating a response. Please try rephrasing your question.',
        confidence: 0,
      };
    }
  }

  /**
   * Prepare context text from data
   */
  private prepareContextText(data: any[], filters: QueryFilters): string {
    return data
      .map((item, index) => {
        const parts = [];

        if (item.body) parts.push(`Review: ${item.body}`);
        if (item.private_feedback)
          parts.push(`Private Feedback: ${item.private_feedback}`);
        if (item.title) parts.push(`Title: ${item.title}`);
        if (item.additional_thoughts)
          parts.push(`Additional Thoughts: ${item.additional_thoughts}`);

        // Add ratings
        const ratings = [];
        if (item.overall) ratings.push(`Overall: ${item.overall}/5`);
        if (item.communication)
          ratings.push(`Communication: ${item.communication}/5`);
        if (item.roomCleanliness)
          ratings.push(`Cleanliness: ${item.roomCleanliness}/5`);
        if (item.value) ratings.push(`Value: ${item.value}/5`);
        if (item.location) ratings.push(`Location: ${item.location}/5`);
        if (item.facilities) ratings.push(`Facilities: ${item.facilities}/5`);
        if (item.checkin) ratings.push(`Check-in: ${item.checkin}/5`);
        if (item.accuracy) ratings.push(`Accuracy: ${item.accuracy}/5`);
        if (item.overall_stay)
          ratings.push(`Overall Stay: ${item.overall_stay}/5`);

        if (ratings.length > 0) {
          parts.push(`Ratings: ${ratings.join(', ')}`);
        }

        // Add metadata
        const metadata = [];
        if (item.building_name)
          metadata.push(`Building: ${item.building_name}`);
        if (item.city) metadata.push(`City: ${item.city}`);
        if (item.channel_name) metadata.push(`Channel: ${item.channel_name}`);
        if (item.createdDateTime)
          metadata.push(`Date: ${item.createdDateTime}`);

        if (metadata.length > 0) {
          parts.push(`Metadata: ${metadata.join(', ')}`);
        }

        return `Feedback ${index + 1}:\n${parts.join('\n')}`;
      })
      .join('\n\n');
  }

  /**
   * Sanitize filters to prevent JSON parsing issues
   */
  private sanitizeFilters(filters: QueryFilters): QueryFilters {
    const sanitized: QueryFilters = {};

    // Sanitize string fields
    if (filters.building && typeof filters.building === 'string') {
      sanitized.building = filters.building
        .replace(/[\x00-\x1F\x7F]/g, '')
        .trim();
    }
    if (filters.city && typeof filters.city === 'string') {
      sanitized.city = filters.city.replace(/[\x00-\x1F\x7F]/g, '').trim();
    }
    if (filters.channelName && typeof filters.channelName === 'string') {
      sanitized.channelName = filters.channelName
        .replace(/[\x00-\x1F\x7F]/g, '')
        .trim();
    }
    if (filters.dateFrom && typeof filters.dateFrom === 'string') {
      sanitized.dateFrom = filters.dateFrom
        .replace(/[\x00-\x1F\x7F]/g, '')
        .trim();
    }
    if (filters.dateTo && typeof filters.dateTo === 'string') {
      sanitized.dateTo = filters.dateTo.replace(/[\x00-\x1F\x7F]/g, '').trim();
    }

    // Copy numeric and boolean fields as-is
    if (filters.published !== undefined) {
      sanitized.published = Boolean(filters.published);
    }
    if (filters.minOverall !== undefined) {
      sanitized.minOverall = Number(filters.minOverall);
    }
    if (filters.maxOverall !== undefined) {
      sanitized.maxOverall = Number(filters.maxOverall);
    }

    return sanitized;
  }

  /**
   * Build WHERE clause for filters
   */
  private buildWhereClause(filters: QueryFilters): string {
    const conditions = [];

    if (filters.building && typeof filters.building === 'string') {
      conditions.push('ma.multi_building LIKE ?');
    }
    if (filters.city && typeof filters.city === 'string') {
      conditions.push('ma.city LIKE ?');
    }
    if (filters.channelName && typeof filters.channelName === 'string') {
      conditions.push('res.channel_name LIKE ?');
    }
    if (filters.published !== undefined) {
      conditions.push('r.is_published = ?');
    }
    if (filters.minOverall !== undefined) {
      conditions.push('r.overall >= ?');
    }
    if (filters.maxOverall !== undefined) {
      conditions.push('r.overall <= ?');
    }
    if (filters.dateFrom && typeof filters.dateFrom === 'string') {
      conditions.push('r.createdDateTime >= ?');
    }
    if (filters.dateTo && typeof filters.dateTo === 'string') {
      conditions.push('r.createdDateTime <= ?');
    }

    return conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  }

  /**
   * Build WHERE parameters for filters
   */
  private buildWhereParams(filters: QueryFilters): any[] {
    const params = [];

    if (filters.building && typeof filters.building === 'string') {
      params.push(`%${filters.building}%`);
    }
    if (filters.city && typeof filters.city === 'string') {
      params.push(`%${filters.city}%`);
    }
    if (filters.channelName && typeof filters.channelName === 'string') {
      params.push(`%${filters.channelName}%`);
    }
    if (filters.published !== undefined) {
      params.push(filters.published ? 1 : 0);
    }
    if (filters.minOverall !== undefined) {
      params.push(filters.minOverall);
    }
    if (filters.maxOverall !== undefined) {
      params.push(filters.maxOverall);
    }
    if (filters.dateFrom && typeof filters.dateFrom === 'string') {
      params.push(filters.dateFrom);
    }
    if (filters.dateTo && typeof filters.dateTo === 'string') {
      params.push(filters.dateTo);
    }

    return params;
  }

  /**
   * Format filters for display
   */
  private formatFilters(filters: QueryFilters): string {
    const filterParts = [];

    if (filters.building) filterParts.push(`Building: ${filters.building}`);
    if (filters.city) filterParts.push(`City: ${filters.city}`);
    if (filters.channelName)
      filterParts.push(`Channel: ${filters.channelName}`);
    if (filters.published !== undefined)
      filterParts.push(`Published: ${filters.published}`);
    if (filters.minOverall !== undefined)
      filterParts.push(`Min Overall: ${filters.minOverall}`);
    if (filters.maxOverall !== undefined)
      filterParts.push(`Max Overall: ${filters.maxOverall}`);
    if (filters.dateFrom) filterParts.push(`From: ${filters.dateFrom}`);
    if (filters.dateTo) filterParts.push(`To: ${filters.dateTo}`);

    return filterParts.length > 0
      ? filterParts.join(', ')
      : 'No filters applied';
  }

  /**
   * Calculate confidence score
   */
  private calculateConfidence(data: any[], question: string): number {
    if (data.length === 0) return 0;

    let confidence = 0.5; // Base confidence

    // Increase confidence based on data quality
    const hasTextContent = data.some(
      (item) => item.body || item.private_feedback || item.additional_thoughts,
    );
    if (hasTextContent) confidence += 0.2;

    // Increase confidence based on data quantity
    if (data.length >= 10) confidence += 0.2;
    else if (data.length >= 5) confidence += 0.1;

    // Increase confidence if question seems relevant to hospitality
    const hospitalityKeywords = [
      'clean',
      'dirty',
      'location',
      'value',
      'communication',
      'check-in',
      'amenities',
      'noise',
      'comfort',
    ];
    const questionLower = question.toLowerCase();
    const hasRelevantKeywords = hospitalityKeywords.some((keyword) =>
      questionLower.includes(keyword),
    );
    if (hasRelevantKeywords) confidence += 0.1;

    return Math.min(confidence, 1.0);
  }

  /**
   * Format sources data to include Building, Channel, and City information
   */
  private formatSources(sources: any[]): any[] {
    return sources.map((source) => ({
      reservation_id: source.reservation_id,
      body: source.body,
      private_feedback: source.private_feedback,
      title: source.title,
      additional_thoughts: source.additional_thoughts,
      overall: source.overall,
      communication: source.communication,
      roomCleanliness: source.roomCleanliness,
      value: source.value,
      location: source.location,
      facilities: source.facilities,
      checkin: source.checkin,
      accuracy: source.accuracy,
      createdDateTime: source.createdDateTime,
      overall_stay: source.overall_stay,
      similarity: source.similarity,
      // Add Building, Channel, and City information
      building: source.building_name || 'N/A',
      channel: source.channel_name || 'N/A',
      city: source.city || 'N/A',
    }));
  }

  /**
   * Validate that the AI answer doesn't contradict the source data
   */
  private validateAnswerAgainstData(
    answer: string,
    contextData: any[],
    question: string,
  ): string {
    try {
      // Extract key terms from the question
      const questionLower = question.toLowerCase();
      const keyTerms = this.extractKeywords(question);

      // Check if the answer claims "no evidence" or "no information" when data exists
      const answerLower = answer.toLowerCase();
      const claimsNoEvidence =
        answerLower.includes('no evidence') ||
        answerLower.includes('no information') ||
        answerLower.includes('no data') ||
        answerLower.includes('not mentioned') ||
        answerLower.includes('no complaints') ||
        answerLower.includes('no issues');

      if (claimsNoEvidence && keyTerms.length > 0) {
        // Check if any source data contains the key terms
        const hasRelevantData = contextData.some((data) => {
          const contentFields = [
            data.body,
            data.private_feedback,
            data.additional_thoughts,
            data.combined_text_content,
            data.title,
          ].filter((field) => field && typeof field === 'string');

          const combinedContent = contentFields.join(' ').toLowerCase();
          return keyTerms.some((term) =>
            combinedContent.includes(term.toLowerCase()),
          );
        });

        if (hasRelevantData) {
          this.logger.warn(
            'AI answer contradicts source data - correcting response',
          );

          // Generate a corrected response
          const correctedAnswer = this.generateCorrectedAnswer(
            contextData,
            question,
            keyTerms,
          );
          return correctedAnswer;
        }
      }

      return answer;
    } catch (error) {
      this.logger.error('Error validating answer against data:', error);
      return answer; // Return original answer if validation fails
    }
  }

  /**
   * Generate a corrected answer when AI contradicts the data
   */
  private generateCorrectedAnswer(
    contextData: any[],
    question: string,
    keyTerms: string[],
  ): string {
    const relevantData = contextData.filter((data) => {
      const contentFields = [
        data.body,
        data.private_feedback,
        data.additional_thoughts,
        data.combined_text_content,
        data.title,
      ].filter((field) => field && typeof field === 'string');

      const combinedContent = contentFields.join(' ').toLowerCase();
      return keyTerms.some((term) =>
        combinedContent.includes(term.toLowerCase()),
      );
    });

    if (relevantData.length === 0) {
      return 'Based on the feedback data, there is no specific information related to your question.';
    }

    let correctedAnswer = `Based on the feedback data, there IS evidence related to your question. `;

    // Extract specific examples
    const examples = relevantData
      .slice(0, 3)
      .map((data, index) => {
        const contentFields = [
          data.body,
          data.private_feedback,
          data.additional_thoughts,
          data.combined_text_content,
          data.title,
        ].filter((field) => field && typeof field === 'string');

        const content = contentFields.join(' ').substring(0, 200) + '...';
        return `Example ${index + 1}: ${content}`;
      })
      .join('\n\n');

    correctedAnswer += `\n\nSpecific examples from the data:\n${examples}`;

    return correctedAnswer;
  }

  /**
   * Filter results to ensure they are relevant to the question
   */
  private filterRelevantResults(results: any[], question: string): any[] {
    if (results.length === 0) return results;

    const questionLower = question.toLowerCase();
    const keywords = this.extractKeywords(question);

    // If no keywords extracted, return all results (fallback)
    if (keywords.length === 0) {
      this.logger.warn('No keywords extracted for relevance filtering');
      return results;
    }

    return results.filter((result) => {
      // Check if any of the content fields contain relevant keywords
      const contentFields = [
        result.body,
        result.private_feedback,
        result.additional_thoughts,
        result.combined_text_content,
        result.title,
      ].filter((field) => field && typeof field === 'string');

      const combinedContent = contentFields.join(' ').toLowerCase();

      // Check for exact keyword matches
      const hasKeywordMatch = keywords.some((keyword) =>
        combinedContent.includes(keyword.toLowerCase()),
      );

      // For specific queries, be more strict
      if (questionLower.includes('coffee') || questionLower.includes('maker')) {
        return (
          combinedContent.includes('coffee') &&
          combinedContent.includes('maker')
        );
      }

      if (questionLower.includes('tea') && questionLower.includes('towel')) {
        return (
          combinedContent.includes('tea') && combinedContent.includes('towel')
        );
      }

      if (questionLower.includes('towel')) {
        return (
          combinedContent.includes('towel') || combinedContent.includes('dish')
        );
      }

      // For other queries, check if keywords are present
      return hasKeywordMatch;
    });
  }

  /**
   * Apply additional filters to vector search results
   */
  private applyAdditionalFilters(results: any[], filters: QueryFilters): any[] {
    let buildingFiltered = 0;
    let cityFiltered = 0;
    let channelFiltered = 0;
    let dateFiltered = 0;

    const filteredResults = results.filter((result, index) => {
      try {
        // Building filter
        if (
          filters.building &&
          typeof filters.building === 'string' &&
          result.building_name &&
          typeof result.building_name === 'string' &&
          !result.building_name
            .toLowerCase()
            .includes(filters.building.toLowerCase())
        ) {
          buildingFiltered++;
          return false;
        }

        // City filter
        if (
          filters.city &&
          typeof filters.city === 'string' &&
          result.city &&
          typeof result.city === 'string' &&
          !result.city.toLowerCase().includes(filters.city.toLowerCase())
        ) {
          cityFiltered++;
          return false;
        }

        // Channel filter
        if (
          filters.channelName &&
          typeof filters.channelName === 'string' &&
          result.channel_name &&
          typeof result.channel_name === 'string' &&
          !result.channel_name
            .toLowerCase()
            .includes(filters.channelName.toLowerCase())
        ) {
          channelFiltered++;
          return false;
        }

        // Published filter
        if (
          filters.published !== undefined &&
          result.is_published !== undefined
        ) {
          const isPublished = Boolean(result.is_published);
          if (isPublished !== filters.published) {
            return false;
          }
        }

        // Overall rating filters
        if (filters.minOverall !== undefined && result.overall !== undefined) {
          if (result.overall < filters.minOverall) {
            return false;
          }
        }

        if (filters.maxOverall !== undefined && result.overall !== undefined) {
          if (result.overall > filters.maxOverall) {
            return false;
          }
        }

        // Date filters
        if (
          filters.dateFrom &&
          typeof filters.dateFrom === 'string' &&
          result.createdDateTime
        ) {
          const resultDate = new Date(result.createdDateTime);
          const fromDate = new Date(filters.dateFrom);
          if (resultDate < fromDate) {
            dateFiltered++;
            return false;
          }
        }

        if (
          filters.dateTo &&
          typeof filters.dateTo === 'string' &&
          result.createdDateTime
        ) {
          const resultDate = new Date(result.createdDateTime);
          const toDate = new Date(filters.dateTo);
          if (resultDate > toDate) {
            dateFiltered++;
            return false;
          }
        }

        return true;
      } catch (error) {
        this.logger.warn(
          `Error filtering result ${index} (reservation ${result.reservation_id}): ${error.message}`,
        );
        // Include the result if filtering fails to avoid losing data
        return true;
      }
    });

    return filteredResults;
  }

  /**
   * Fallback text-based search using keyword matching
   */
  private async performTextBasedSearch(
    question: string,
    filters: QueryFilters,
    limit: number,
  ): Promise<any[]> {
    this.logger.log(`Performing text-based search for: "${question}"`);

    // Extract keywords from the question
    const keywords = this.extractKeywords(question);

    if (keywords.length === 0) {
      this.logger.warn('No keywords extracted from question');
      return [];
    }

    // Build search query with keyword matching
    const keywordConditions = keywords
      .map(
        () =>
          `(r.body LIKE ? OR r.private_feedback LIKE ? OR f.additional_thoughts LIKE ?)`,
      )
      .join(' OR ');

    const searchQuery = `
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
        res.channel_name,
        ma.multi_building as building_name,
        ma.city
      FROM reviews r
      LEFT JOIN feedback f ON r.reservation_id = f.reservation_id
      LEFT JOIN reservations res ON r.reservation_id = res.reservation_id
      LEFT JOIN multiunit_attributes ma ON res.multiunit_id = ma.multiunit_id
      WHERE (${keywordConditions})
      ${this.buildWhereClause(filters)}
      ORDER BY r.createdDateTime DESC
      LIMIT ?
    `;

    // Build parameters for keyword matching
    const keywordParams = [];
    keywords.forEach((keyword) => {
      const searchTerm = `%${keyword}%`;
      keywordParams.push(searchTerm, searchTerm, searchTerm);
    });

    const whereParams = this.buildWhereParams(filters);
    return this.dataSource.query(searchQuery, [
      ...keywordParams,
      ...whereParams,
      limit,
    ]);
  }

  /**
   * Extract keywords from a question
   */
  private extractKeywords(question: string): string[] {
    // Remove common stop words and extract meaningful keywords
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
    ]);

    return question
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 2 && !stopWords.has(word))
      .slice(0, 5); // Limit to 5 keywords
  }
}
