import { Module, forwardRef } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { QUEUE_NAMES } from '../redis/redis.constants';
import { NotificationQueueService } from './services/notification-queue.service';
import { PricingSyncQueueService } from './services/pricing-sync-queue.service';
import { AiClassificationQueueService } from './services/ai-classification-queue.service';
import { QueueCleanupService } from './services/queue-cleanup.service';
import { NotificationProcessor } from './processors/notification.processor';
import { PricingSyncProcessor } from './processors/pricing-sync.processor';
import { AiClassificationProcessor } from './processors/ai-classification.processor';
import { RedisModule } from '../redis/redis.module';
import { RedisService } from '../redis/redis.service';
import { QueuesController } from './queues.controller';
import { QueueMonitorController } from './queue-monitor.controller';
import { keys } from 'src/configs/keys';
import { MarketModule } from 'src/market/market.module';

@Module({
  imports: [
    ConfigModule,
    RedisModule,
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async () => {
        // BullMQ connection configuration optimized for remote Redis
        const connectionOptions: any = {
          host: keys.redis_host || 'localhost',
          port: +keys.redis_port || 6379,
          password: keys.redis_password,
          db: parseInt(keys.redis_db || '0'),
          // Critical BullMQ settings
          maxRetriesPerRequest: null, // Required for BullMQ workers
          enableReadyCheck: false,
          // Optimized timeouts for remote Redis
          connectTimeout: 45000, // 45 seconds for remote connections
          commandTimeout: 30000, // 30 seconds for commands
          lazyConnect: true, // Let BullMQ handle connection timing
          // Connection pool settings for better performance
          retryDelayOnFailover: 200, // Increased delay
          retryStrategy: (times) => {
            // More aggressive retry strategy for remote Redis
            const delay = Math.min(times * 100, 5000); // Up to 5 seconds
            if (times <= 3) {
              console.log(
                `BullMQ Redis retry attempt ${times}, waiting ${delay}ms`,
              );
            }
            return times > 10 ? null : delay; // Stop after 10 attempts
          },
          // Network optimization settings
          keepAlive: 60000, // 60 seconds keep-alive
          family: 4, // IPv4
          // Additional stability for remote connections
          enableOfflineQueue: true, // Don't queue commands when offline
          reconnectOnError: (err) => {
            const targetError = 'READONLY';
            return err.message.includes(targetError);
          },
        };

        // Add username if provided (for Redis ACL)
        if (keys.redis_username) {
          connectionOptions.username = keys.redis_username;
        }

        console.log('🚀 Initializing BullMQ with Redis config:', {
          host: connectionOptions.host,
          port: connectionOptions.port,
          db: connectionOptions.db,
          hasAuth: !!(connectionOptions.password || connectionOptions.username),
        });

        return {
          connection: connectionOptions,
          defaultJobOptions: {
            // ⚡ AGGRESSIVE CLEANUP - Critical for limited Redis memory (256MB)
            // With allkeys-lru, keeping too many jobs causes BullMQ metadata corruption
            removeOnComplete: {
              age: 18000, // Remove completed jobs older than 1 hour
              count: 15, // Keep only last 10 completed jobs
            },
            removeOnFail: {
              age: 86400, // Remove failed jobs older than 24 hours
              count: 5, // Keep only last 5 failed jobs for debugging
            },
            attempts: 3,
            backoff: {
              type: 'exponential',
              delay: 2000,
            },
          },
        };
      },
    }),
    // Register individual queues
    BullModule.registerQueue(
      { name: QUEUE_NAMES.EMAIL },
      { name: QUEUE_NAMES.NOTIFICATION },
      { name: QUEUE_NAMES.PRICING_SYNC },
      { name: QUEUE_NAMES.TASK_PROCESSING },
      { name: QUEUE_NAMES.DATA_SYNC },
      { name: QUEUE_NAMES.AI_CLASSIFICATION },
    ),
    forwardRef(() => MarketModule),
  ],
  controllers: [QueuesController, QueueMonitorController],
  providers: [
    // Redis Service
    RedisService,
    // Queue Services
    NotificationQueueService,
    PricingSyncQueueService,
    AiClassificationQueueService,
    // Queue Maintenance
    QueueCleanupService,
    // Processors
    NotificationProcessor,
    PricingSyncProcessor,
    AiClassificationProcessor,
  ],
  exports: [
    RedisService,
    NotificationQueueService,
    PricingSyncQueueService,
    AiClassificationQueueService,
    AiClassificationProcessor,
    QueueCleanupService,
  ],
})
export class QueuesModule {}
