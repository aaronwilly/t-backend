import * as dotenv from 'dotenv';
import { CommentAiSummary } from 'src/comments/entities/comment-ai-summary.entity';
import { CommentAttachment } from 'src/comments/entities/comment-attachment.entity';
import { Comment } from 'src/comments/entities/comment.entity';
import { IntelligenceAIMetric } from 'src/tasks/entities/intelligence-ai-metric.entity';
import { IntelligenceEventTrigger } from 'src/tasks/entities/intelligence-event-trigger.entity';
import { IntelligenceExecution } from 'src/tasks/entities/intelligence-execution.entity';
import { IntelligenceTriggerAction } from 'src/tasks/entities/intelligence-trigger-action.entity';
import { IntelligenceTriggerCondition } from 'src/tasks/entities/intelligence-trigger-condition.entity';
import { IntelligenceWorkflowStep } from 'src/tasks/entities/intelligence-workflow-step.entity';
import { IntelligenceWorkflow } from 'src/tasks/entities/intelligence-workflow.entity';
import {
  RequirementFulfillment,
  RequirementItem,
  RequirementSection,
  RequirementsTemplate,
  TaskRequirements,
} from 'src/requirements-templates/entities';
import { Task } from 'src/tasks/entities/task.entity';
import {
  FcmToken,
  NotificationPreference,
  PushNotification,
} from 'src/mobile-notifications/entities';
dotenv.config();

export enum Environment {
  Production = 'production',
  Development = 'development',
}

export const keys = {
  jwtSecret: process.env.JWT_SECRET,
  mongoURIListings: process.env.MONGO_URI,
  mongoURIZendesk: process.env.MONGO_URI_ZENDESK,
  environment: (process.env.APP_ENV as Environment) || Environment.Production,
  frontendUrl: process.env.FRONTEND_URL,
  gptGuestUrl: process.env.GPT_GUEST_URL,
  devFrontendUrl: process.env.DEV_FRONTEND_URL,
  adminFrontendUrl: process.env.ADMIN_FRONTEND_URL,
  devWebUrl: process.env.DEV_WEB_URL,
  groundedOpsDevUrl: process.env.GROUNDED_OPS_DEV_URL,
  port: process.env.PORT || 3000,
  zendeskCommentSecret: process.env.ZENDESK_COMMENT_SECRET,
  guestyTokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY,
  guestyFetchTokenKey: process.env.GUESTY_FETCH_TOKEN_ENDPOINT_KEY,
  zendeskReservation: {
    host: process.env.HYATUS_DB_HOST,
    port: 3306,
    username: process.env.HYATUS_DB_USERNAME,
    password: process.env.HYATUS_DB_PASSWORD,
    database: 'reservation_history',
    entities: [
      Comment,
      CommentAttachment,
      CommentAiSummary,
      IntelligenceWorkflow,
      IntelligenceWorkflowStep,
      IntelligenceEventTrigger,
      IntelligenceTriggerAction,
      IntelligenceTriggerCondition,
      IntelligenceExecution,
      IntelligenceAIMetric,
      RequirementsTemplate,
      RequirementSection,
      RequirementItem,
      TaskRequirements,
      Task,
      RequirementFulfillment,
      FcmToken,
      PushNotification,
      NotificationPreference,
    ],
    synchronize: false,
    // ⚡ CONNECTION POOL CONFIGURATION - Critical for preventing connection leaks!
    poolSize: 10, // Maximum number of connections in pool (default is 10)
    extra: {
      // mysql2 pool options (https://github.com/sidorares/node-mysql2#using-connection-pools)
      connectionLimit: 10, // Max connections in pool
      waitForConnections: true, // Queue queries when pool is full
      queueLimit: 0, // Unlimited queue size
      connectTimeout: 60000, // 60 seconds to establish connection
      // ⚡ IDLE CONNECTION CLEANUP - Release idle connections back to pool
      // Note: mysql2 doesn't have client-side idle timeout like pg
      // Set these to allow pool to manage connections more efficiently
      acquireTimeout: 60000, // 60 seconds to acquire connection from pool
      timeout: 60000, // 60 seconds for query execution
      // Connection idle timeout - close idle connections after 10 minutes
      idleTimeoutMillis: 600000, // 10 minutes
      // Enable keep-alive to prevent idle connection drops
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000, // 10 seconds before first keepalive probe
    },
    logging:
      process.env.DB_LOGGING === 'true'
        ? (['error', 'warn', 'schema'] as any)
        : false,
    maxQueryExecutionTime: 30000, // Log slow queries (30 seconds)
  },
  rentalUnited: {
    username: process.env.RENTAL_UNITED_USERNAME,
    password: process.env.RENTAL_UNITED_PASSWORD,
  },
  openAI: {
    apiKey: process.env.OPENAI_API_KEY,
  },
  googleCaptchaSecret: process.env.RECAPTCHA_SECRET_KEY,
  googleTranslateApiKey: process.env.GOOGLE_TRANSLATE_API_KEY,
  resendApiKey: process.env.RESEND_API_TOKEN,
  gptPricingAdminSecret: process.env.GPT_PRICING_ADMIN_SECRET,
  scraperApiAuth: process.env.SCRAPER_API_AUTH,
  guesty: {
    clientId: process.env.GUESTY_CLIENT_ID,
    clientSecret: process.env.GUESTY_CLIENT_SECRET,
  },
  breezeway: {
    clientId: process.env.BREEZEWAY_CLIENT_ID,
    clientSecret: process.env.BREEZEWAY_CLIENT_SECRET,
  },
  baseUrl: process.env.BASE_URL,
  SANITY_PROJECT_ID: '8jrmvfp8',
  SANITY_DATASET: 'production',
  pricingAppBaseUrl: process.env.PRICING_APP_BASE_URL,
  slackPricingAlert: process.env.SLACK_PRICING_ALERT,
  slackBotToken: process.env.SLACK_BOT_TOKEN,
  calamariApiKey: process.env.CALAMARI_API_KEY,
  calamariBaseUrl: process.env.CALAMARI_BASE_URL || 'https://api.calamari.io',
  calamariTenantName: process.env.CALAMARI_TENANT_NAME,
  calamariUsername: process.env.CALAMARI_USERNAME,
  calamariPassword: process.env.CALAMARI_PASSWORD,
  pricingAppBearerToken: process.env.PRICING_APP_BEARER_TOKEN,
  stripeSecretKey: process.env.STRIPE_SECRET_KEY,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  redis_host: process.env.REDIS_HOST,
  redis_port: process.env.REDIS_PORT,
  redis_password: process.env.REDIS_PASSWORD,
  redis_username: process.env.REDIS_USERNAME,
  redis_db: process.env.REDIS_DB,
  aws: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    region: process.env.AWS_REGION || 'us-east-1',
    s3BucketName: process.env.AWS_S3_BUCKET_NAME || 'hyatus-logos',
  },
};
