import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  Param,
  HttpStatus,
  HttpCode,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiBody,
  ApiParam,
} from '@nestjs/swagger';
import { EmbeddingsService } from './embeddings.service';
import { CategoryExtractionService } from './category-extraction.service';
import {
  AIQueryService,
  QueryFilters,
  AIQueryResult,
} from './ai-query.service';

@ApiTags('embeddings')
@Controller('embeddings')
export class EmbeddingsController {
  private readonly logger = new Logger(EmbeddingsController.name);

  constructor(
    private readonly embeddingsService: EmbeddingsService,
    private readonly categoryExtractionService: CategoryExtractionService,
    private readonly aiQueryService: AIQueryService,
  ) {}

  @Post('process/:reservationId')
  @ApiOperation({
    summary: 'Process comprehensive embeddings and analysis for a reservation',
    description:
      'Generate embeddings, extract themes, keywords, and categories from all feedback sources for a reservation',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Comprehensive embeddings and analysis processed successfully',
  })
  async processComprehensiveEmbeddings(
    @Param('reservationId') reservationId: string,
  ) {
    await this.embeddingsService.processReviewEmbeddings(reservationId);
    return {
      message: 'Comprehensive embeddings and analysis processed successfully',
    };
  }

  @Post('query')
  @ApiOperation({
    summary: 'Ask questions about feedback data',
    description:
      'Process natural language queries about feedback and reviews with AI using score-based vector search',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description: 'Natural language question about feedback',
        },
        filters: {
          type: 'object',
          properties: {
            building: { type: 'string' },
            city: { type: 'string' },
            channelName: { type: 'string' },
            published: { type: 'boolean' },
            minOverall: { type: 'number' },
            maxOverall: { type: 'number' },
            dateFrom: { type: 'string' },
            dateTo: { type: 'string' },
          },
        },
        threshold: {
          type: 'number',
          description:
            'Similarity threshold (0.0-1.0). Results above this score will be included',
          default: 0.2,
        },
      },
      required: ['question'],
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Query processed successfully',
    schema: {
      type: 'object',
      properties: {
        answer: { type: 'string' },
        sources: {
          type: 'array',
          description:
            'All results above threshold, sorted by similarity score',
        },
        confidence: { type: 'number' },
        query_type: { type: 'string' },
        total_results: {
          type: 'number',
          description: 'Total number of results above threshold',
        },
      },
    },
  })
  @HttpCode(HttpStatus.OK)
  async processQuery(
    @Body()
    body: {
      question: string;
      filters?: QueryFilters;
      threshold?: number;
    },
  ): Promise<AIQueryResult> {
    return this.aiQueryService.processQuery(
      body.question,
      body.filters || {},
      body.threshold || 0.2,
    );
  }

  @Get('vector-search')
  @ApiOperation({
    summary: 'Perform vector similarity search',
    description:
      'Search for similar feedback using comprehensive vector embeddings with score-based filtering',
  })
  @ApiQuery({ name: 'query', required: true, description: 'Search query text' })
  @ApiQuery({
    name: 'threshold',
    required: false,
    description: 'Similarity threshold (0.0-1.0)',
    type: Number,
  })
  @ApiQuery({
    name: 'maxResults',
    required: false,
    description: 'Maximum number of results to return',
    type: Number,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Vector search completed successfully',
  })
  async vectorSearch(
    @Query('query') query: string,
    @Query('threshold') threshold: number = 0.2,
    @Query('maxResults') maxResults: number = 100,
  ) {
    return this.embeddingsService.vectorSearch(query, threshold, maxResults);
  }

  @Get('negative-review-themes')
  @ApiOperation({
    summary: 'Analyze keyword themes in negative reviews',
    description:
      'Get frequency counts of themes and keywords from negative reviews based on filter criteria: ratings, gpt, sentiment, feedback, or all',
  })
  @ApiQuery({
    name: 'filter',
    required: false,
    description:
      'Filter criteria for negative reviews: ratings (ratings < 5.0, excluding null and 5.0), gpt (gpt_satisfaction_core_negative exists), sentiment (gpt_sentiment < 3), feedback (overall_stay <= 4), or all (combines all criteria)',
    enum: ['ratings', 'gpt', 'sentiment', 'feedback', 'all'],
    example: 'all',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Negative review themes analysis completed successfully',
    schema: {
      type: 'object',
      properties: {
        summary: {
          type: 'object',
          properties: {
            totalReviews: {
              type: 'number',
              description: 'Total number of reviews',
            },
            negativeReviews: {
              type: 'number',
              description:
                'Number of negative reviews based on filter criteria',
            },
            negativePercentage: {
              type: 'string',
              description: 'Percentage of negative reviews',
            },
            filter: {
              type: 'string',
              description: 'Filter used for negative review detection',
            },
            negativeThreshold: {
              type: 'string',
              description:
                'Description of criteria used for negative review detection',
            },
            dateRange: {
              type: 'object',
              properties: {
                from: {
                  type: 'string',
                  description: 'Earliest review date (YYYY-MM-DD)',
                },
                to: {
                  type: 'string',
                  description: 'Latest review date (YYYY-MM-DD)',
                },
              },
            },
            uniqueThemes: {
              type: 'number',
              description: 'Number of unique themes found',
            },
            uniqueKeywords: {
              type: 'number',
              description: 'Number of unique keywords found',
            },
          },
        },
        themes: {
          type: 'array',
          description: 'Themes sorted by frequency (highest to lowest)',
          items: {
            type: 'object',
            properties: {
              theme: { type: 'string' },
              count: { type: 'number' },
            },
          },
        },
        keywords: {
          type: 'array',
          description: 'Keywords sorted by frequency (highest to lowest)',
          items: {
            type: 'object',
            properties: {
              keyword: { type: 'string' },
              count: { type: 'number' },
            },
          },
        },
      },
    },
  })
  async getNegativeReviewThemes(@Query('filter') filter?: string) {
    return this.embeddingsService.getNegativeReviewThemes(filter);
  }

  @Get('overall-average-by-multiunit')
  @ApiOperation({
    summary: 'Get overall average rating by multiunit_id for given time range',
    description:
      'Calculate average overall rating grouped by multiunit_id with optional date range, multiunit, and filter criteria',
  })
  @ApiQuery({
    name: 'dateFrom',
    required: false,
    description: 'Start date (YYYY-MM-DD)',
    type: String,
  })
  @ApiQuery({
    name: 'dateTo',
    required: false,
    description: 'End date (YYYY-MM-DD)',
    type: String,
  })
  @ApiQuery({
    name: 'multiunitIds',
    required: false,
    description: 'Comma-separated list of multiunit IDs',
    type: String,
  })
  @ApiQuery({
    name: 'filter',
    required: false,
    description:
      'Filter criteria for reviews: ratings (ratings < 5.0, excluding null and 5.0), gpt (gpt_satisfaction_core_negative exists), sentiment (gpt_sentiment < 3), feedback (overall_stay <= 4), or all (combines all criteria)',
    enum: ['ratings', 'gpt', 'sentiment', 'feedback', 'all'],
    example: 'all',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Overall average by multiunit retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        summary: {
          type: 'object',
          properties: {
            totalMultiunits: {
              type: 'number',
              description: 'Number of multiunits with reviews',
            },
            totalReviews: {
              type: 'number',
              description:
                'Total number of reviews (including those without ratings)',
            },
            totalReviewsWithRatings: {
              type: 'number',
              description: 'Total number of reviews that have ratings',
            },
            overallAverage: {
              type: 'number',
              description:
                'Overall average rating across all multiunits (calculated from reviews with ratings only)',
            },
            dateRange: {
              type: 'object',
              properties: {
                from: { type: 'string', description: 'Start date filter' },
                to: { type: 'string', description: 'End date filter' },
              },
            },
            filters: {
              type: 'object',
              properties: {
                multiunitIds: {
                  type: 'string',
                  description: 'Multiunit IDs filter',
                },
                dateFrom: { type: 'string', description: 'Start date filter' },
                dateTo: { type: 'string', description: 'End date filter' },
              },
            },
          },
        },
        multiunits: {
          type: 'array',
          description:
            'Multiunits sorted by average rating (highest to lowest)',
          items: {
            type: 'object',
            properties: {
              multiunit_id: { type: 'string', description: 'Multiunit ID' },
              building_name: { type: 'string', description: 'Building name' },
              city: { type: 'string', description: 'City' },
              review_count: {
                type: 'number',
                description: 'Number of reviews',
              },
              average_rating: {
                type: 'string',
                description: 'Average rating (formatted to 2 decimal places)',
              },
              min_rating: { type: 'number', description: 'Minimum rating' },
              max_rating: { type: 'number', description: 'Maximum rating' },
              rating_range: {
                type: 'string',
                description: 'Rating range (min-max)',
              },
              date_range: {
                type: 'object',
                properties: {
                  earliest: {
                    type: 'string',
                    description: 'Earliest review date (YYYY-MM-DD)',
                  },
                  latest: {
                    type: 'string',
                    description: 'Latest review date (YYYY-MM-DD)',
                  },
                },
              },
            },
          },
        },
      },
    },
  })
  async getOverallAverageByMultiunit(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('multiunitIds') multiunitIds?: string,
    @Query('filter') filter?: string,
  ) {
    // Parse multiunit IDs if provided
    const parsedMultiunitIds = multiunitIds
      ? multiunitIds
          .split(',')
          .map((id) => id.trim())
          .filter((id) => id.length > 0)
      : undefined;

    return this.embeddingsService.getOverallAverageByMultiunit(
      dateFrom,
      dateTo,
      parsedMultiunitIds,
      filter,
    );
  }

  @Get('review-counts-by-rating')
  @ApiOperation({
    summary: 'Get review counts grouped by overall rating',
    description:
      'Get count of reviews for each rating (0-10 scale) with percentages',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Review counts by rating retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        summary: {
          type: 'object',
          properties: {
            totalReviews: {
              type: 'number',
              description: 'Total number of reviews',
            },
            negativeReviews: {
              type: 'number',
              description: 'Number of negative reviews (0-5)',
            },
            positiveReviews: {
              type: 'number',
              description: 'Number of positive reviews (6-10)',
            },
            negativePercentage: {
              type: 'string',
              description: 'Percentage of negative reviews',
            },
            positivePercentage: {
              type: 'string',
              description: 'Percentage of positive reviews',
            },
          },
        },
        ratingCounts: {
          type: 'object',
          properties: {
            0: { type: 'number', description: 'Count of 0-rating reviews' },
            1: { type: 'number', description: 'Count of 1-rating reviews' },
            2: { type: 'number', description: 'Count of 2-rating reviews' },
            3: { type: 'number', description: 'Count of 3-rating reviews' },
            4: { type: 'number', description: 'Count of 4-rating reviews' },
            5: { type: 'number', description: 'Count of 5-rating reviews' },
            6: { type: 'number', description: 'Count of 6-rating reviews' },
            7: { type: 'number', description: 'Count of 7-rating reviews' },
            8: { type: 'number', description: 'Count of 8-rating reviews' },
            9: { type: 'number', description: 'Count of 9-rating reviews' },
            10: { type: 'number', description: 'Count of 10-rating reviews' },
          },
        },
        ratingBreakdown: {
          type: 'array',
          description: 'Detailed breakdown with counts and percentages',
          items: {
            type: 'object',
            properties: {
              rating: { type: 'number' },
              count: { type: 'number' },
              percentage: { type: 'string' },
            },
          },
        },
      },
    },
  })
  async getReviewCountsByRating() {
    return this.embeddingsService.getReviewCountsByRating();
  }

  @Post('update-stale')
  @ApiOperation({
    summary: 'Update stale embeddings (async)',
    description:
      'Manually trigger update of stale embeddings based on updated_at timestamps. This runs asynchronously to prevent timeouts.',
  })
  @ApiResponse({
    status: HttpStatus.ACCEPTED,
    description: 'Embeddings update started asynchronously',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        status: { type: 'string' },
      },
    },
  })
  async updateStaleEmbeddings() {
    // Start the update process asynchronously
    this.embeddingsService
      .updateStaleEmbeddings()
      .then((result) => {
        this.logger.log(
          `Async embedding update completed: ${result.updated} updated, ${result.errors} errors, ${result.skipped} skipped`,
        );
      })
      .catch((error) => {
        this.logger.error('Async embedding update failed:', error);
      });

    return {
      message:
        'Embeddings update started asynchronously. Check logs for progress and completion status.',
      status: 'started',
    };
  }

  @Post('process-all')
  @ApiOperation({
    summary: 'Process all reservations with embeddings',
    description:
      'Process comprehensive embeddings and analysis for all reservations that have reviews',
  })
  @ApiQuery({
    name: 'batchSize',
    required: false,
    description: 'Number of reservations to process in each batch',
    type: Number,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Bulk processing completed successfully',
    schema: {
      type: 'object',
      properties: {
        processed: { type: 'number' },
        errors: { type: 'number' },
        skipped: { type: 'number' },
        message: { type: 'string' },
      },
    },
  })
  async processAllReservations(@Query('batchSize') batchSize: number = 50) {
    try {
      const result =
        await this.embeddingsService.processAllReservations(batchSize);
      return {
        ...result,
        message: `Bulk processing completed: ${result.processed} processed, ${result.errors} errors, ${result.skipped} skipped`,
      };
    } catch (error) {
      throw new BadRequestException(
        `Failed to process all reservations: ${error.message}`,
      );
    }
  }

  @Post('fix-corrupted-embeddings')
  @ApiOperation({
    summary: 'Check and fix corrupted embedding vectors',
    description:
      'Identify and regenerate corrupted embedding vectors that are causing JSON parsing errors',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Corrupted embeddings check and fix completed',
    schema: {
      type: 'object',
      properties: {
        checked: { type: 'number' },
        fixed: { type: 'number' },
        errors: { type: 'number' },
        message: { type: 'string' },
      },
    },
  })
  async fixCorruptedEmbeddings() {
    try {
      const result =
        await this.embeddingsService.checkAndFixCorruptedEmbeddings();
      return {
        ...result,
        message: `Embedding check completed: ${result.checked} checked, ${result.fixed} fixed, ${result.errors} errors`,
      };
    } catch (error) {
      throw new BadRequestException(
        `Failed to fix corrupted embeddings: ${error.message}`,
      );
    }
  }

  @Get('debug-vector-search')
  @ApiOperation({
    summary: 'Debug vector search functionality',
    description:
      'Check database state, embedding generation, and test vector search with detailed logging',
  })
  @ApiQuery({
    name: 'query',
    required: false,
    description: 'Test query text',
    type: String,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Debug information for vector search',
  })
  async debugVectorSearch(@Query('query') query: string = 'test query') {
    try {
      return await this.embeddingsService.debugVectorSearch(query);
    } catch (error) {
      throw new BadRequestException(
        `Failed to debug vector search: ${error.message}`,
      );
    }
  }

  @Get('update-status')
  @ApiOperation({
    summary: 'Get update status',
    description:
      'Check the current status of embedding updates and get statistics',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Update status information',
  })
  async getUpdateStatus() {
    try {
      return await this.embeddingsService.getUpdateStatus();
    } catch (error) {
      throw new BadRequestException(
        `Failed to get update status: ${error.message}`,
      );
    }
  }

  @Post('trigger-ai-analysis')
  @ApiOperation({
    summary: 'Trigger AI reviews and feedback analysis',
    description:
      'Manually trigger the AI analysis cron job for reviews and feedback processing',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'AI analysis started successfully',
  })
  async triggerAiAnalysis() {
    try {
      this.embeddingsService
        .aiReviewsAndFeedbackAnalysisCron()
        .catch((error) => this.logger.error('AI analysis failed:', error));

      return { message: 'AI analysis started', status: 'started' };
    } catch (error) {
      throw new BadRequestException(
        `Failed to trigger AI analysis: ${error.message}`,
      );
    }
  }

  @Post('regenerate-embeddings')
  @ApiOperation({
    summary: 'Regenerate embeddings with improved pipeline',
    description:
      'Regenerate embeddings using improved text preprocessing for better similarity scores',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Number of embeddings to regenerate',
    type: Number,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Embedding regeneration completed successfully',
  })
  async regenerateEmbeddings(@Query('limit') limit: number = 50) {
    try {
      const result =
        await this.embeddingsService.regenerateEmbeddingsWithImprovedPipeline(
          limit,
        );
      return {
        message: 'Embedding regeneration completed',
        processed: result.processed,
        errors: result.errors,
        status: 'completed',
      };
    } catch (error) {
      throw new BadRequestException(
        `Failed to regenerate embeddings: ${error.message}`,
      );
    }
  }

  @Post('regenerate-embedding/:reservationId')
  @ApiOperation({
    summary: 'Regenerate embedding for specific reservation',
    description:
      'Regenerate embedding for a specific reservation using improved text preprocessing',
  })
  @ApiParam({
    name: 'reservationId',
    required: true,
    description: 'Reservation ID to regenerate embedding for',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Embedding regeneration completed successfully',
  })
  async regenerateEmbeddingForReservation(
    @Param('reservationId') reservationId: string,
  ) {
    try {
      const result =
        await this.embeddingsService.regenerateEmbeddingForReservation(
          reservationId,
        );

      if (result.success) {
        return {
          message: `Embedding regenerated successfully for reservation ${reservationId}`,
          reservationId,
          status: 'completed',
        };
      } else {
        throw new BadRequestException(
          `Failed to regenerate embedding: ${result.error}`,
        );
      }
    } catch (error) {
      throw new BadRequestException(
        `Failed to regenerate embedding for reservation ${reservationId}: ${error.message}`,
      );
    }
  }

  @Post('test-similarity')
  @ApiOperation({
    summary: 'Test similarity between question and specific reservation',
    description:
      'Calculate similarity score between a question and a specific reservation to test vector search quality',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description: 'Question text to test similarity against',
        },
        reservationId: {
          type: 'string',
          description: 'Reservation ID to test similarity with',
        },
      },
      required: ['question', 'reservationId'],
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Similarity test completed successfully',
  })
  async testSimilarity(
    @Body() body: { question: string; reservationId: string },
  ) {
    try {
      const result = await this.embeddingsService.testSimilarityWithReservation(
        body.question,
        body.reservationId,
      );
      return result;
    } catch (error) {
      throw new BadRequestException(
        `Failed to test similarity: ${error.message}`,
      );
    }
  }
}
