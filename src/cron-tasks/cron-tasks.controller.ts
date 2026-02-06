import {
  Controller,
  Post,
  Get,
  HttpCode,
  HttpStatus,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { CronTasksService } from './cron-tasks.service';
import { CronTaskService } from './task.service';
import { Roles } from '../auth/role/roles.decorator';
import { Role } from '../auth/enums/role.enum';

@ApiTags('Cron Tasks')
@Controller('cron-tasks')
@ApiBearerAuth()
export class CronTasksController {
  constructor(
    private readonly cronTasksService: CronTasksService,
    private readonly cronTaskService: CronTaskService,
  ) {}

  @Post('price-sync')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '💰 Trigger Listing Price Sync',
    description: `
    ## Listing Price Sync Cron Task
    
    This endpoint manually triggers the price sync notification system.
    
    ### What it does:
    - Checks all listings with price sync enabled
    - Identifies listings not updated in 24, 48, or 72 hours
    - Sends Slack notifications for outdated listings
    - Auto-triggers price updates for 24hr threshold listings
    - Queues pricing jobs with 30-minute delays
    
    ### Automatic Schedule:
    - Runs every 6 hours automatically
    
    ### ⚠️ Admin Only
    This endpoint requires admin privileges.
    `,
  })
  @ApiResponse({
    status: 200,
    description: 'Price sync task completed successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing authentication token',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Admin role required',
  })
  async triggerPriceSync() {
    await this.cronTaskService.handleListingPriceSyncCron();
    return {
      success: true,
      message: 'Price sync task triggered successfully',
      timestamp: new Date().toISOString(),
    };
  }

  @Post('reservation-sync-30min')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '🔄 Trigger 30-Minute Reservation Sync',
    description: `
    ## 30-Minute Reservation Sync
    
    Syncs recent reservations from Hyatus and optionally other PMS systems.
    
    ### What it does:
    - Fetches Hyatus reservations from last 60 minutes
    - Processes and updates reservation data
    - Updates melted reservation records
    - Reconciles reservation discrepancies
    - Verifies calendar data for active listings
    - Processes reservation contacts
    
    ### Automatic Schedule:
    - Runs every 30 minutes in production
    
    ### ⚠️ Production Only
    This task only runs in production environment.
    
    ### ⚠️ Admin Only
    This endpoint requires admin privileges.
    `,
  })
  @ApiResponse({
    status: 200,
    description: 'Reservation sync completed successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing authentication token',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Admin role required',
  })
  async triggerReservationSync30() {
    await this.cronTaskService.handleReservationSync30Cron();
    return {
      success: true,
      message: '30-minute reservation sync triggered successfully',
      timestamp: new Date().toISOString(),
    };
  }

  @Post('listing-sync-daily')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '📅 Trigger Daily Listing Sync',
    description: `
    ## Daily Listing and Reservation Sync
    
    Comprehensive daily sync for all PMS systems (listings and reservations).
    
    ### What it does:
    - Syncs Hyatus listings (last 48 hours)
    - Syncs Hostaway listings and reservations (last 48 hours)
    - Syncs Guesty listings and reservations (last 48 hours)
    - Refreshes PMS tokens as needed
    
    ### Automatic Schedule:
    - Runs daily at 10:00 PM
    
    ### Supported PMS:
    - Hyatus (Rentals United)
    - Hostaway
    - Guesty
    
    ### Note:
    This syncs both listings AND reservations for all PMS systems.
    
    ### ⚠️ Admin Only
    This endpoint requires admin privileges.
    `,
  })
  @ApiResponse({
    status: 200,
    description: 'Daily listing sync completed successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing authentication token',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Admin role required',
  })
  async triggerListingSyncDaily() {
    await this.cronTaskService.handleListingSync24Cron();
    return {
      success: true,
      message: 'Daily listing sync triggered successfully',
      timestamp: new Date().toISOString(),
    };
  }

  @Post('refresh-tokens-and-verify-pricing')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '🔐 Refresh Tokens & Verify Pricing',
    description: `
    ## Token Refresh and Price Verification
    
    Daily maintenance task for API tokens and pricing verification.
    
    ### What it does:
    - Refreshes Guesty API tokens
    - Fetches all active, listed single/MTL units
    - Verifies pricing accuracy across all listings
    - Generates pricing verification report
    
    ### Automatic Schedule:
    - Runs daily at 12:00 PM (noon)
    
    ### Filters Applied:
    - Active listings only
    - Listed properties only
    - Single units and MTL (Mid-Term Lease)
    - Hides duplicate listings
    
    ### ⚠️ Admin Only
    This endpoint requires admin privileges.
    `,
  })
  @ApiResponse({
    status: 200,
    description:
      'Token refresh and pricing verification completed successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing authentication token',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Admin role required',
  })
  async triggerRefreshTokensAndVerifyPricing() {
    await this.cronTaskService.refreshTokensAndPriceVerify();
    return {
      success: true,
      message: 'Token refresh and pricing verification triggered successfully',
      timestamp: new Date().toISOString(),
    };
  }

  @Post('update-stale-embeddings')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '🤖 Update Stale Embeddings',
    description: `
    ## AI Embeddings Update
    
    Updates outdated vector embeddings for AI search functionality.
    
    ### What it does:
    - Identifies stale/outdated embeddings
    - Regenerates embeddings for updated content
    - Optimizes search and AI chat performance
    - Reports updated, skipped, and error counts
    
    ### Automatic Schedule:
    - Runs daily at 2:00 AM
    
    ### Purpose:
    - Maintains AI search accuracy
    - Ensures up-to-date semantic search
    - Optimizes chatbot responses
    
    ### ⚠️ Admin Only
    This endpoint requires admin privileges.
    `,
  })
  @ApiResponse({
    status: 200,
    description: 'Stale embeddings updated successfully',
    schema: {
      example: {
        success: true,
        message: 'Stale embeddings update triggered successfully',
        timestamp: '2025-10-21T12:00:00.000Z',
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing authentication token',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Admin role required',
  })
  async triggerUpdateStaleEmbeddings() {
    await this.cronTaskService.updateStaleEmbeddingsCron();
    return {
      success: true,
      message: 'Stale embeddings update triggered successfully',
      timestamp: new Date().toISOString(),
    };
  }

  @Post('update-future-blocks-and-cleaner-check')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '🧹 Update Future Blocks & Cleaner Assignment Check',
    description: `
    ## Future Blocks and Cleaning Assignment AI Analysis
    
    Updates future booking blocks and performs AI-powered cleaning assignment verification.
    
    ### What it does:
    - Updates future blocks for all active listings
    - Runs AI analysis on cleaning task assignments (next 2 days)
    - Identifies missing or incorrect cleaner assignments
    - Sends Slack notifications for urgent unassigned tasks
    - Saves complete analysis results for review
    
    ### AI Analysis Features:
    - Detects unassigned cleaning tasks
    - Suggests appropriate cleaners based on:
      - Location/city
      - Checkout timing
      - Cleaner availability
      - Historical patterns
    - Prioritizes urgent assignments (≤2 days out)
    
    ### Automatic Schedule:
    - Runs daily at 12:00 PM (noon)
    
    ### Notifications:
    - Posts to #cleaning-notifications for urgent tasks
    - Includes links to assign tasks and view reservations
    
    ### ⚠️ Admin Only
    This endpoint requires admin privileges.
    `,
  })
  @ApiResponse({
    status: 200,
    description:
      'Future blocks updated and cleaner assignments checked successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing authentication token',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Admin role required',
  })
  async triggerUpdateFutureBlocksAndCleanerCheck() {
    await this.cronTaskService.updateFutureBlocksAndCleanerCheckCron();
    return {
      success: true,
      message: 'Future blocks update and cleaner check triggered successfully',
      timestamp: new Date().toISOString(),
    };
  }

  @Post('confirm-snoozed-tasks')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '⏰ Auto-Confirm Snoozed Tasks',
    description: `
    ## Snoozed Tasks Auto-Confirmation
    
    Automatically confirms tasks that have been snoozed and reached their snooze end time.
    
    ### What it does:
    - Checks all snoozed tasks
    - Identifies tasks past their snooze end time
    - Auto-confirms eligible tasks
    - Updates task status and notifications
    
    ### Automatic Schedule:
    - Runs every hour
    
    ### Use Case:
    - Ensures time-sensitive tasks don't get stuck in snoozed state
    - Maintains workflow continuity
    - Prevents missed deadlines
    
    ### ⚠️ Admin Only
    This endpoint requires admin privileges.
    `,
  })
  @ApiResponse({
    status: 200,
    description: 'Snoozed tasks checked and auto-confirmed successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing authentication token',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Admin role required',
  })
  async triggerConfirmSnoozedTasks() {
    await this.cronTaskService.handleSnoozedTasksConfirmation();
    return {
      success: true,
      message: 'Snoozed tasks auto-confirmation triggered successfully',
      timestamp: new Date().toISOString(),
    };
  }

  @Post('sync-breezeway-users')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '👥 Weekly Breezeway User Sync',
    description: `
    ## Breezeway User Synchronization
    
    Syncs user data from Breezeway platform to local database.
    
    ### What it does:
    - Fetches all users from Breezeway
    - Creates new user records for unmatched users
    - Updates existing user information
    - Matches users based on email/identifiers
    - Reports sync statistics (created, updated, matched, unmatched)
    
    ### Automatic Schedule:
    - Runs weekly on Sundays at 2:00 AM (UTC)
    
    ### Sync Results Include:
    - Number of users created
    - Number of users updated
    - Number of users matched
    - Total users processed
    - List of unmatched users (for manual review)
    
    ### ⚠️ Admin Only
    This endpoint requires admin privileges.
    `,
  })
  @ApiResponse({
    status: 200,
    description: 'Breezeway user sync completed successfully',
    schema: {
      example: {
        success: true,
        message: 'Breezeway user sync triggered successfully',
        timestamp: '2025-10-21T12:00:00.000Z',
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing authentication token',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Admin role required',
  })
  async triggerBreezewayUserSync() {
    await this.cronTaskService.weeklyBreezewayUserSync();
    return {
      success: true,
      message: 'Breezeway user sync triggered successfully',
      timestamp: new Date().toISOString(),
    };
  }

  @Post('trigger-all')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '🚀 Trigger All Cron Tasks (Sequential)',
    description: `
    ## Trigger All Cron Tasks
    
    ⚠️ **WARNING**: This will trigger ALL cron tasks sequentially.
    
    This is a comprehensive maintenance operation that should be used with caution.
    
    ### Tasks Executed (in order):
    1. Price Sync
    2. 30-Minute Reservation Sync
    3. Daily Listing Sync
    4. Token Refresh & Price Verification
    5. Update Stale Embeddings
    6. Future Blocks & Cleaner Check
    7. Auto-Confirm Snoozed Tasks
    8. Breezeway User Sync
    9. Abnormal Pricing Check (RU vs DB, ≥80% error rate)
    
    ### ⚠️ Important Notes:
    - This operation can take a long time to complete
    - Heavy database and API usage
    - Should only be used for maintenance or testing
    - Not recommended during peak hours
    
    ### ⚠️ Admin Only
    This endpoint requires admin privileges.
    `,
  })
  @ApiResponse({
    status: 200,
    description: 'All cron tasks triggered successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing authentication token',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Admin role required',
  })
  async triggerAllCronTasks() {
    const startTime = Date.now();
    const results = [];

    try {
      await this.cronTaskService.handleListingPriceSyncCron();
      results.push({ task: 'Price Sync', status: 'completed' });
    } catch (error) {
      results.push({
        task: 'Price Sync',
        status: 'failed',
        error: error.message,
      });
    }

    try {
      await this.cronTaskService.handleReservationSync30Cron();
      results.push({ task: '30-Min Reservation Sync', status: 'completed' });
    } catch (error) {
      results.push({
        task: '30-Min Reservation Sync',
        status: 'failed',
        error: error.message,
      });
    }

    try {
      await this.cronTaskService.handleListingSync24Cron();
      results.push({ task: 'Daily Listing Sync', status: 'completed' });
    } catch (error) {
      results.push({
        task: 'Daily Listing Sync',
        status: 'failed',
        error: error.message,
      });
    }

    try {
      await this.cronTaskService.refreshTokensAndPriceVerify();
      results.push({
        task: 'Token Refresh & Price Verify',
        status: 'completed',
      });
    } catch (error) {
      results.push({
        task: 'Token Refresh & Price Verify',
        status: 'failed',
        error: error.message,
      });
    }

    try {
      await this.cronTaskService.updateStaleEmbeddingsCron();
      results.push({ task: 'Update Stale Embeddings', status: 'completed' });
    } catch (error) {
      results.push({
        task: 'Update Stale Embeddings',
        status: 'failed',
        error: error.message,
      });
    }

    try {
      await this.cronTaskService.updateFutureBlocksAndCleanerCheckCron();
      results.push({
        task: 'Future Blocks & Cleaner Check',
        status: 'completed',
      });
    } catch (error) {
      results.push({
        task: 'Future Blocks & Cleaner Check',
        status: 'failed',
        error: error.message,
      });
    }

    try {
      await this.cronTaskService.handleSnoozedTasksConfirmation();
      results.push({
        task: 'Auto-Confirm Snoozed Tasks',
        status: 'completed',
      });
    } catch (error) {
      results.push({
        task: 'Auto-Confirm Snoozed Tasks',
        status: 'failed',
        error: error.message,
      });
    }

    try {
      await this.cronTaskService.weeklyBreezewayUserSync();
      results.push({ task: 'Breezeway User Sync', status: 'completed' });
    } catch (error) {
      results.push({
        task: 'Breezeway User Sync',
        status: 'failed',
        error: error.message,
      });
    }

    try {
      await this.cronTaskService.checkAbnormalPricingCron(80);
      results.push({
        task: 'Abnormal Pricing Check (RU vs DB, ≥80%)',
        status: 'completed',
      });
    } catch (error) {
      results.push({
        task: 'Abnormal Pricing Check (RU vs DB, ≥80%)',
        status: 'failed',
        error: error.message,
      });
    }

    const endTime = Date.now();
    const duration = ((endTime - startTime) / 1000).toFixed(2);

    return {
      success: true,
      message: 'All cron tasks execution completed',
      duration: `${duration} seconds`,
      timestamp: new Date().toISOString(),
      results,
    };
  }

  @Get('trigger-negative-review-check')
  @ApiOperation({
    summary: 'Manually trigger negative review auto-task check',
    description:
      'Checks for recent negative reviews and triggers automated task workflows',
  })
  @ApiResponse({
    status: 200,
    description: 'Negative review check completed',
  })
  async triggerNegativeReviewCheck() {
    await this.cronTasksService.checkNegativeReviewsForAutoTasks();
    return {
      message: 'Negative review check triggered successfully',
      note: 'Check logs for results',
    };
  }

  @Post('check-abnormal-pricing')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      '💰 Check Abnormal Pricing - RU vs DB Comparison (30-day LOS @ $5000)',
    description: `
    ## Abnormal Pricing Detection - RU vs DB Mismatch
    
    Compares Rentals United API pricing with database pricing to detect mismatches where RU shows $5000 for 30-day stays.
    
    ### What it does:
    - Fetches all active, listed single/MTL units
    - Queries RU API for current 30-day LOS pricing
    - Compares RU pricing with database pricing
    - Only alerts when RU=$5000 AND (DB is missing OR DB has different price)
    - If both RU and DB show $5000, no alert (this is OK)
    - Filters listings by error threshold percentage
    
    ### Automatic Schedule:
    - Runs every 30 minutes with 80% threshold
    
    ### Error Threshold:
    - Default: 80% (only show listings with ≥80% error rate)
    - Set to 0 to show all listings with any errors
    - Error rate = (error dates / total dates) × 100
    
    ### Detection Logic:
    **Flags as issue when:**
    - RU shows $5000 for 30-day LOS
    - AND Database is missing that date
    - OR Database has a different price (not $5000)
    - AND Error percentage ≥ threshold
    
    **No alert when:**
    - Both RU and DB show $5000 (in sync)
    - Error percentage < threshold
    
    ### Filters Applied:
    - Active listings only
    - Listed properties only
    - Single units and MTL (Mid-Term Lease)
    - Hides duplicate listings
    
    ### Purpose:
    - Detects RU/DB synchronization issues
    - Prevents pricing errors from going unnoticed
    - Ensures database stays in sync with RU
    - Identifies missing pricing data
    - Focuses on high-severity issues
    
    ### ⚠️ Admin Only
    This endpoint requires admin privileges.
    `,
  })
  @ApiQuery({
    name: 'errorThreshold',
    required: false,
    type: Number,
    description:
      'Minimum error percentage to include listing (0-100). Default: 80',
    example: 80,
  })
  @ApiResponse({
    status: 200,
    description: 'Abnormal pricing check completed successfully',
    schema: {
      example: {
        success: true,
        message: 'Abnormal pricing check completed successfully',
        errorThreshold: 80,
        timestamp: '2025-10-27T12:00:00.000Z',
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing authentication token',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Admin role required',
  })
  async triggerAbnormalPricingCheck(
    @Query('errorThreshold') errorThreshold?: number,
  ) {
    const threshold = errorThreshold !== undefined ? errorThreshold : 80;
    await this.cronTaskService.checkAbnormalPricingCron(threshold);
    return {
      success: true,
      message: 'Abnormal pricing check completed successfully',
      errorThreshold: threshold,
      timestamp: new Date().toISOString(),
    };
  }
}
