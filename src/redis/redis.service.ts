import { Injectable, Inject, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS_CLIENT, REDIS_KEYS } from './redis.constants';

@Injectable()
export class RedisService {
  private readonly logger = new Logger(RedisService.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redisClient: Redis) {}

  /**
   * Get a value from Redis
   */
  async get(key: string): Promise<string | null> {
    try {
      return await this.redisClient.get(key);
    } catch (error) {
      this.logger.error(`Error getting key ${key}: ${error.message}`);
      return null;
    }
  }

  /**
   * Set a value in Redis with optional TTL
   */
  async set(key: string, value: string, ttlSeconds?: number): Promise<boolean> {
    try {
      if (ttlSeconds) {
        await this.redisClient.setex(key, ttlSeconds, value);
      } else {
        await this.redisClient.set(key, value);
      }
      return true;
    } catch (error) {
      this.logger.error(`Error setting key ${key}: ${error.message}`);
      return false;
    }
  }

  /**
   * Delete a key from Redis
   */
  async del(key: string): Promise<boolean> {
    try {
      const result = await this.redisClient.del(key);
      return result > 0;
    } catch (error) {
      this.logger.error(`Error deleting key ${key}: ${error.message}`);
      return false;
    }
  }

  /**
   * Check if a key exists
   */
  async exists(key: string): Promise<boolean> {
    try {
      const result = await this.redisClient.exists(key);
      return result === 1;
    } catch (error) {
      this.logger.error(
        `Error checking existence of key ${key}: ${error.message}`,
      );
      return false;
    }
  }

  /**
   * Set TTL for a key
   */
  async expire(key: string, seconds: number): Promise<boolean> {
    try {
      const result = await this.redisClient.expire(key, seconds);
      return result === 1;
    } catch (error) {
      this.logger.error(`Error setting TTL for key ${key}: ${error.message}`);
      return false;
    }
  }

  /**
   * Get multiple keys at once
   */
  async mget(keys: string[]): Promise<(string | null)[]> {
    try {
      return await this.redisClient.mget(...keys);
    } catch (error) {
      this.logger.error(`Error getting multiple keys: ${error.message}`);
      return keys.map(() => null);
    }
  }

  /**
   * Set multiple key-value pairs at once
   */
  async mset(keyValuePairs: Record<string, string>): Promise<boolean> {
    try {
      const pairs = Object.entries(keyValuePairs).flat();
      await this.redisClient.mset(...pairs);
      return true;
    } catch (error) {
      this.logger.error(`Error setting multiple keys: ${error.message}`);
      return false;
    }
  }

  /**
   * Increment a numeric value
   */
  async incr(key: string): Promise<number | null> {
    try {
      return await this.redisClient.incr(key);
    } catch (error) {
      this.logger.error(`Error incrementing key ${key}: ${error.message}`);
      return null;
    }
  }

  /**
   * Decrement a numeric value
   */
  async decr(key: string): Promise<number | null> {
    try {
      return await this.redisClient.decr(key);
    } catch (error) {
      this.logger.error(`Error decrementing key ${key}: ${error.message}`);
      return null;
    }
  }

  /**
   * Get keys matching a pattern
   */
  async keys(pattern: string): Promise<string[]> {
    try {
      return await this.redisClient.keys(pattern);
    } catch (error) {
      this.logger.error(
        `Error getting keys with pattern ${pattern}: ${error.message}`,
      );
      return [];
    }
  }

  /**
   * Hash operations
   */
  async hset(key: string, field: string, value: string): Promise<boolean> {
    try {
      const result = await this.redisClient.hset(key, field, value);
      return result >= 0;
    } catch (error) {
      this.logger.error(
        `Error setting hash field ${field} in ${key}: ${error.message}`,
      );
      return false;
    }
  }

  async hget(key: string, field: string): Promise<string | null> {
    try {
      return await this.redisClient.hget(key, field);
    } catch (error) {
      this.logger.error(
        `Error getting hash field ${field} from ${key}: ${error.message}`,
      );
      return null;
    }
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    try {
      return await this.redisClient.hgetall(key);
    } catch (error) {
      this.logger.error(
        `Error getting all hash fields from ${key}: ${error.message}`,
      );
      return {};
    }
  }

  /**
   * List operations
   */
  async lpush(key: string, ...values: string[]): Promise<number | null> {
    try {
      return await this.redisClient.lpush(key, ...values);
    } catch (error) {
      this.logger.error(`Error pushing to list ${key}: ${error.message}`);
      return null;
    }
  }

  async rpop(key: string): Promise<string | null> {
    try {
      return await this.redisClient.rpop(key);
    } catch (error) {
      this.logger.error(`Error popping from list ${key}: ${error.message}`);
      return null;
    }
  }

  async llen(key: string): Promise<number | null> {
    try {
      return await this.redisClient.llen(key);
    } catch (error) {
      this.logger.error(`Error getting list length ${key}: ${error.message}`);
      return null;
    }
  }

  /**
   * Cache helper methods using predefined keys
   */
  async cacheUserRating(
    userId: string,
    rating: number,
    ttlSeconds = 3600,
  ): Promise<boolean> {
    const key = `${REDIS_KEYS.userRating}${userId}`;
    return this.set(key, rating.toString(), ttlSeconds);
  }

  async getUserRating(userId: string): Promise<number | null> {
    const key = `${REDIS_KEYS.userRating}${userId}`;
    const rating = await this.get(key);
    return rating ? parseInt(rating, 10) : null;
  }

  async setTaskProcessing(
    taskId: string,
    processingData: any,
    ttlSeconds = 1800,
  ): Promise<boolean> {
    const key = `${REDIS_KEYS.taskProcessing}${taskId}`;
    return this.set(key, JSON.stringify(processingData), ttlSeconds);
  }

  async getTaskProcessing(taskId: string): Promise<any | null> {
    const key = `${REDIS_KEYS.taskProcessing}${taskId}`;
    const data = await this.get(key);
    try {
      return data ? JSON.parse(data) : null;
    } catch (error) {
      this.logger.error(
        `Error parsing task processing data for ${taskId}: ${error.message}`,
      );
      return null;
    }
  }

  async clearTaskProcessing(taskId: string): Promise<boolean> {
    const key = `${REDIS_KEYS.taskProcessing}${taskId}`;
    return this.del(key);
  }

  /**
   * Health check
   */
  async ping(): Promise<boolean> {
    try {
      const result = await this.redisClient.ping();
      console.log('Redis ping result:', result);

      return result === 'PONG';
    } catch (error) {
      this.logger.error(`Redis ping failed: ${error.message}`);
      return false;
    }
  }

  /**
   * Get Redis client info
   */
  async info(): Promise<string | null> {
    try {
      return await this.redisClient.info();
    } catch (error) {
      this.logger.error(`Error getting Redis info: ${error.message}`);
      return null;
    }
  }

  /**
   * Get the raw Redis client for advanced operations
   */
  getClient(): Redis {
    return this.redisClient;
  }
}
