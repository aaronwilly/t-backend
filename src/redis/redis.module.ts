import { Module, OnModuleDestroy, Inject, Logger } from '@nestjs/common';
import Redis, { RedisOptions } from 'ioredis';
import { REDIS_CLIENT, REDIS_MAX_RETRY_DURATION } from './redis.constants';
import { keys } from 'src/configs/keys';

type RedisRetryStrategyType = {
  delay: number | null;
  retryDuration: number;
};

export const redisRetryStrategy = (
  times: number,
  totalRetryDuration: number,
): RedisRetryStrategyType => {
  // Exponential backoff, cap at 30 seconds
  const delay = Math.min(1000 * 2 ** times, 30000);
  const currentRetryDuration = totalRetryDuration + delay;

  if (currentRetryDuration >= REDIS_MAX_RETRY_DURATION) {
    console.error(
      'REDIS: Stopping reconnection attempts. Max retry duration reached.',
    );
    return {
      delay: null,
      retryDuration: currentRetryDuration,
    };
  }

  console.log(
    `REDIS: connection retry, attempt ${times}, waiting for ${delay}ms`,
  );
  return {
    delay,
    retryDuration: currentRetryDuration,
  };
};

export const redisOptions = (): RedisOptions => {
  let totalRetryDuration = 0;

  const options: RedisOptions = {
    host: keys.redis_host || 'localhost',
    port: +keys.redis_port || 6379,
    password: keys.redis_password,
    showFriendlyErrorStack: true,
    lazyConnect: true,
    // Aligned with BullMQ timeouts but more conservative for API operations
    commandTimeout: 20000, // 20 seconds for regular operations
    connectTimeout: 30000, // 30 seconds connection timeout
    // For regular Redis operations, we can keep retries (different from BullMQ workers)
    maxRetriesPerRequest: 3, // Allow retries for regular Redis operations
    retryStrategy: (times) => {
      const { delay, retryDuration } = redisRetryStrategy(
        times,
        totalRetryDuration,
      );
      totalRetryDuration = retryDuration;
      return delay;
    },
    // Additional production-ready settings aligned with BullMQ
    keepAlive: 60000, // Match BullMQ keep-alive
    family: 4, // Use IPv4
    db: parseInt(keys.redis_db || '0'), // Database number
    // Reduce connection conflicts
    enableOfflineQueue: true, // Allow queuing for regular operations
  };

  // Add username if provided
  if (keys.redis_username) {
    options.username = keys.redis_username;
  }

  return options;
};

@Module({
  imports: [],
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: async () => {
        const client = new Redis(redisOptions());

        // Event handlers for connection monitoring
        client.on('connect', () => {
          console.log('REDIS: Connected to Redis server');
        });

        client.on('ready', () => {
          console.log('REDIS: Redis client ready');
        });

        client.on('error', (error) => {
          console.error(`REDIS: Error connecting: "${error.message}"`);
        });

        client.on('close', () => {
          console.log('REDIS: Connection closed');
        });

        client.on('reconnecting', (delay) => {
          console.log(`REDIS: Reconnecting in ${delay}ms`);
        });

        try {
          await client.connect();
          console.log('REDIS: Successfully connected and authenticated');
        } catch (error) {
          console.error(`REDIS: Failed to connect: ${error.message}`);
          // Don't throw here - let the application start and retry connection
        }

        return client;
      },
    },
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule implements OnModuleDestroy {
  private readonly logger = new Logger(RedisModule.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redisClient: Redis) {}

  /**
   * Properly disconnect Redis client on module destroy to prevent connection leaks
   */
  async onModuleDestroy() {
    this.logger.log('🔌 Closing Redis connection...');
    try {
      if (this.redisClient && this.redisClient.status !== 'end') {
        await this.redisClient.quit();
        this.logger.log('✅ Redis connection closed gracefully');
      }
    } catch (error) {
      this.logger.error(`Error closing Redis connection: ${error.message}`);
      // Force disconnect if quit fails
      try {
        this.redisClient.disconnect();
      } catch (e) {
        // Ignore
      }
    }
  }

  static forRoot() {
    return {
      module: RedisModule,
      global: true,
    };
  }
}
