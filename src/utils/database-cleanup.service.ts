import {
  Injectable,
  Logger,
  OnModuleDestroy,
  BeforeApplicationShutdown,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/**
 * Service to properly cleanup database connections on application shutdown.
 * This prevents orphaned "sleeping" connections from accumulating in MySQL.
 */
@Injectable()
export class DatabaseCleanupService
  implements OnModuleDestroy, BeforeApplicationShutdown
{
  private readonly logger = new Logger(DatabaseCleanupService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Called before the application starts shutting down.
   * Good place to stop accepting new work.
   */
  async beforeApplicationShutdown(signal?: string) {
    this.logger.log(
      `🛑 Application shutdown signal received: ${signal || 'unknown'}`,
    );
  }

  /**
   * Called when the module is being destroyed.
   * Properly close the TypeORM DataSource to release all pooled connections.
   */
  async onModuleDestroy() {
    this.logger.log('🔌 Cleaning up database connections...');

    try {
      if (this.dataSource && this.dataSource.isInitialized) {
        // Log current pool status before closing
        const pool = (this.dataSource.driver as any).pool;
        if (pool) {
          const activeConnections = pool._allConnections?.length || 'unknown';
          const freeConnections = pool._freeConnections?.length || 'unknown';
          this.logger.log(
            `📊 Pool status before shutdown: Active=${activeConnections}, Free=${freeConnections}`,
          );
        }

        // Destroy the data source - this closes all connections
        await this.dataSource.destroy();
        this.logger.log('✅ TypeORM DataSource destroyed successfully');
      } else {
        this.logger.log('ℹ️  DataSource was not initialized, nothing to close');
      }
    } catch (error) {
      this.logger.error(
        `❌ Error closing database connections: ${error.message}`,
        error.stack,
      );
    }
  }
}
