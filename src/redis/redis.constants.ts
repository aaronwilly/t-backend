export const REDIS_CLIENT = 'REDIS_CLIENT';

export const REDIS_KEYS = {
  userRating: 'user:rating:',
  taskProcessing: 'task:processing:',
  reservationCache: 'reservation:cache:',
  pricingSync: 'pricing:sync:',
  emailQueue: 'email:queue:',
  notificationQueue: 'notification:queue:',
};

export const REDIS_MAX_RETRY_DURATION = 5 * 60 * 1000; // 5 minutes

export const QUEUE_NAMES = {
  EMAIL: 'email-queue',
  NOTIFICATION: 'notification-queue',
  PRICING_SYNC: 'pricing-sync-queue',
  TASK_PROCESSING: 'task-processing-queue',
  DATA_SYNC: 'data-sync-queue',
  AI_CLASSIFICATION: 'ai-classification-queue',
};
