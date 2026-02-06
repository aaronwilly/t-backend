import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { FileLoggerService } from './file-logger.service';

@Injectable()
export class ConnectionMonitorService implements OnModuleInit {
  private readonly logger = new Logger(ConnectionMonitorService.name);
  private readonly fileLogger: FileLoggerService;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional()
    @InjectConnection('listings')
    private readonly mongoListings?: Connection,
    @Optional()
    @InjectConnection('zendesk')
    private readonly mongoZendesk?: Connection,
  ) {
    this.fileLogger = new FileLoggerService();
  }

  async onModuleInit() {
    this.logger.log('🔍 Connection Monitor initialized');
    this.fileLogger.logToFile('='.repeat(80), 'INFO');
    this.fileLogger.logToFile('Connection Monitor Service Started', 'INFO');
    this.fileLogger.logToFile(
      `Log file location: ${this.fileLogger.getLogFilePath()}`,
      'INFO',
    );

    // Verify pool configuration on startup
    const poolConfig = (this.dataSource.driver as any).pool;
    const configuredPoolSize = poolConfig?.config?.connectionLimit || 'NOT SET';
    const configMsg = `Configured Pool Size: ${configuredPoolSize}`;

    this.logger.log(`⚙️  ${configMsg}`);
    this.fileLogger.logToFile(configMsg, 'INFO');

    if (configuredPoolSize === 'NOT SET' || configuredPoolSize > 10) {
      const warning =
        '⚠️  WARNING: Pool size not properly configured or too large!';
      this.logger.warn(warning);
      this.fileLogger.logToFile(warning, 'WARN');
    }

    this.fileLogger.logToFile('='.repeat(80), 'INFO');
    // Log initial connection status
    await this.logConnectionStatus();
  }

  /**
   * Monitor database connections every 5 minutes
   */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async monitorConnections() {
    // Rotate log file if needed before logging
    this.fileLogger.rotateLogIfNeeded();
    await this.logConnectionStatus();
  }

  /**
   * Get MySQL connection pool status
   */
  private async getMySQLConnectionStatus(): Promise<any> {
    try {
      const result = await this.dataSource.query(
        'SHOW STATUS WHERE Variable_name IN ("Threads_connected", "Max_used_connections", "Aborted_connects", "Aborted_clients")',
      );

      const stats: any = {};
      if (Array.isArray(result)) {
        result.forEach((row: any) => {
          stats[row.Variable_name] = row.Value;
        });
      }

      // Get pool configuration
      const poolConfig = (this.dataSource.driver as any).pool;

      return {
        activeConnections: parseInt(stats.Threads_connected || '0', 10),
        maxUsedConnections: parseInt(stats.Max_used_connections || '0', 10),
        abortedConnects: parseInt(stats.Aborted_connects || '0', 10),
        abortedClients: parseInt(stats.Aborted_clients || '0', 10),
        poolSize: poolConfig?.config?.connectionLimit || 10,
        isInitialized: this.dataSource.isInitialized,
      };
    } catch (error) {
      this.logger.error(
        'Failed to get MySQL connection status:',
        error.message,
      );
      this.fileLogger.logToFile(
        `Failed to get MySQL connection status: ${error.message}`,
        'ERROR',
      );
      return null;
    }
  }

  /**
   * Get detailed list of active MySQL connections
   */
  private async getMySQLActiveConnections(): Promise<any[]> {
    try {
      const processlist = await this.dataSource.query('SHOW PROCESSLIST');

      // Filter and format the connections
      return processlist.map((proc: any) => ({
        id: proc.Id,
        user: proc.User,
        host: proc.Host, // IP address and port
        database: proc.db || 'none',
        command: proc.Command,
        time: proc.Time, // seconds
        state: proc.State || 'idle',
        info: proc.Info ? proc.Info.substring(0, 100) : null, // First 100 chars of query
      }));
    } catch (error) {
      this.logger.error('Failed to get active connections:', error.message);
      return [];
    }
  }

  /**
   * Get MongoDB connection pool status
   */
  private getMongoDBConnectionStatus(
    connection: Connection,
    name: string,
  ): any {
    try {
      const db = connection.db;
      if (!db) {
        return { name, status: 'not connected' };
      }

      // Get configured options from connection
      const mongoClient = (connection as any).client;
      const options = mongoClient?.options;
      const maxPoolSize = options?.maxPoolSize || 10;
      const minPoolSize = options?.minPoolSize || 2;

      // Initialize with defaults
      let totalConnections: number | string = 'unknown';
      let availableConnections: number | string = 'unknown';
      let activeConnections: number | string = 'unknown';
      let pendingOperations = 0;
      let checkoutCount = 0;

      try {
        const topology = mongoClient?.topology;

        if (topology) {
          // Modern MongoDB driver v5+ (Mongoose 7/8)
          const servers = topology.s?.servers;

          if (servers && servers.size > 0) {
            let totalConn = 0;
            let availConn = 0;
            let checkouts = 0;

            // Iterate through servers
            for (const [serverAddress, server] of servers) {
              try {
                // Try multiple pool access patterns
                let pool = server.s?.pool;

                // Alternative paths for different MongoDB driver versions
                if (!pool) {
                  pool = server.pool;
                }
                if (!pool) {
                  pool = (server as any).connectionPool;
                }

                if (pool) {
                  // Try different property names across driver versions
                  const total =
                    pool.totalConnectionCount ||
                    pool.connectionCount ||
                    pool.poolSize ||
                    pool.size ||
                    0;

                  const avail =
                    pool.availableConnectionCount ||
                    pool.available ||
                    pool.availableCount ||
                    0;

                  const checkout =
                    pool.checkedOutCount || pool.currentCheckouts || 0;

                  totalConn += total;
                  availConn += avail;
                  checkouts += checkout;

                  // Debug log (only on first check)
                  if (
                    totalConn === 0 &&
                    process.env.DEBUG_MONGO_POOL === 'true'
                  ) {
                    this.logger.debug(
                      `[${name}] Pool properties:`,
                      Object.keys(pool),
                    );
                  }
                }
              } catch (err) {
                // Skip this server
              }
            }

            if (totalConn > 0) {
              totalConnections = totalConn;
              availableConnections = availConn;
              checkoutCount = checkouts;
              activeConnections =
                checkouts > 0 ? checkouts : totalConn - availConn;
            } else if (checkouts > 0) {
              // We got checkout count but not total
              checkoutCount = checkouts;
              activeConnections = checkouts;
              totalConnections = `~${checkouts}+`;
            }
          }

          // Try to get pending operations
          const waitQueue = topology.s?.waitQueue;
          if (waitQueue) {
            pendingOperations = waitQueue.size || waitQueue.length || 0;
          }
        }

        // Fallback approaches if still unknown
        if (totalConnections === 'unknown') {
          // Try serverStatus command (requires actual query)
          // We'll use a simpler approach - just show configured values
          if (connection.readyState === 1) {
            // Connection is active, show estimate based on config
            totalConnections = `2-${maxPoolSize}`;
            availableConnections = 'varies';
            activeConnections = 'varies';
          }
        }
      } catch (err) {
        this.logger.debug(
          `Could not get detailed MongoDB pool stats for ${name}: ${err.message}`,
        );
      }

      return {
        name,
        readyState: connection.readyState,
        host: connection.host,
        configuredMaxPool: maxPoolSize,
        configuredMinPool: minPoolSize,
        totalConnections,
        availableConnections,
        activeConnections,
        checkoutCount,
        pendingOperations,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get MongoDB status for ${name}:`,
        error.message,
      );
      return {
        name,
        status: 'error',
        readyState: connection.readyState,
        configuredMaxPool: 10,
        configuredMinPool: 2,
        totalConnections: 'error',
        availableConnections: 'error',
        activeConnections: 'error',
      };
    }
  }

  /**
   * Log comprehensive connection status
   */
  async logConnectionStatus() {
    try {
      const mysqlStatus = await this.getMySQLConnectionStatus();
      const activeConnections = await this.getMySQLActiveConnections();

      const stats: any = {
        timestamp: new Date().toISOString(),
        mysql: mysqlStatus,
        activeConnectionsCount: activeConnections.length,
        mongodb: {},
      };

      // Log to file - structured JSON format
      this.fileLogger.logToFile('━'.repeat(80), 'INFO');
      this.fileLogger.logToFile('DATABASE CONNECTION STATUS', 'INFO');
      this.fileLogger.logToFile('━'.repeat(80), 'INFO');

      // Console logs - pretty format
      this.logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      this.logger.log('📊 DATABASE CONNECTION STATUS');
      this.logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

      // MySQL Status
      if (mysqlStatus) {
        const mysqlLog = [
          '🗄️  MySQL (TypeORM):',
          `   Active Connections: ${mysqlStatus.activeConnections}`,
          `   Max Used Connections: ${mysqlStatus.maxUsedConnections}`,
          `   Pool Size: ${mysqlStatus.poolSize}`,
          `   Aborted Connects: ${mysqlStatus.abortedConnects}`,
          `   Aborted Clients: ${mysqlStatus.abortedClients}`,
          `   Status: ${mysqlStatus.isInitialized ? '✅ Connected' : '❌ Disconnected'}`,
        ].join('\n');

        // Log to console
        this.logger.log(mysqlLog);

        // Log to file
        this.fileLogger.logToFile(mysqlLog, 'INFO');

        // ⚠️ WARNINGS (both console and file)
        if (mysqlStatus.activeConnections > mysqlStatus.poolSize) {
          const warning = `🔴 CRITICAL: ${mysqlStatus.activeConnections} connections EXCEEDS pool limit of ${mysqlStatus.poolSize}! Possible multiple app instances or config not applied.`;
          this.logger.error(warning);
          this.fileLogger.logToFile(warning, 'ERROR');
        } else if (mysqlStatus.activeConnections > mysqlStatus.poolSize * 0.8) {
          const warning = `⚠️  HIGH CONNECTION COUNT: ${mysqlStatus.activeConnections}/${mysqlStatus.poolSize} connections in use (${Math.round((mysqlStatus.activeConnections / mysqlStatus.poolSize) * 100)}%)`;
          this.logger.warn(warning);
          this.fileLogger.logToFile(warning, 'WARN');
        }

        if (mysqlStatus.maxUsedConnections > mysqlStatus.poolSize * 2) {
          const warning = `🔴 HISTORICAL LEAK DETECTED: Peak was ${mysqlStatus.maxUsedConnections} connections! This indicates multiple instances or a connection leak before pool config was applied.`;
          this.logger.error(warning);
          this.fileLogger.logToFile(warning, 'ERROR');
        }

        if (mysqlStatus.abortedConnects > 100) {
          const warning = `⚠️  MANY ABORTED CONNECTS: ${mysqlStatus.abortedConnects} - Check for connection leaks!`;
          this.logger.warn(warning);
          this.fileLogger.logToFile(warning, 'WARN');
        }

        if (mysqlStatus.abortedClients > 500) {
          const warning = `⚠️  MANY ABORTED CLIENTS: ${mysqlStatus.abortedClients} - Connections being terminated unexpectedly!`;
          this.logger.warn(warning);
          this.fileLogger.logToFile(warning, 'WARN');
        }

        // Show active connections details if there are any
        if (activeConnections.length > 0) {
          this.logger.log('\n📋 Active MySQL Connections:');
          this.fileLogger.logToFile('Active MySQL Connections:', 'INFO');

          // Group by host to see which IPs have connections
          const connectionsByHost: { [key: string]: any[] } = {};
          activeConnections.forEach((conn) => {
            const host = conn.host.split(':')[0]; // Extract IP without port
            if (!connectionsByHost[host]) {
              connectionsByHost[host] = [];
            }
            connectionsByHost[host].push(conn);
          });

          // Log summary by host
          for (const [host, conns] of Object.entries(connectionsByHost)) {
            const connInfo = `   ${host}: ${conns.length} connection(s)`;
            this.logger.log(connInfo);
            this.fileLogger.logToFile(connInfo, 'INFO');

            // Show details of each connection
            conns.forEach((conn) => {
              const detail = `      - ID ${conn.id} | User: ${conn.user} | DB: ${conn.database} | Time: ${conn.time}s | State: ${conn.state}`;
              this.logger.log(detail);
              this.fileLogger.logToFile(detail, 'INFO');

              if (conn.info) {
                const query = `        Query: ${conn.info}`;
                this.logger.log(query);
                this.fileLogger.logToFile(query, 'INFO');
              }
            });
          }

          // Log full connection details to file as JSON
          stats.activeConnections = activeConnections;
        }
      }

      // MongoDB Listings Status (if available)
      if (this.mongoListings) {
        const mongoListingsStatus = this.getMongoDBConnectionStatus(
          this.mongoListings,
          'listings',
        );
        stats.mongodb.listings = mongoListingsStatus;

        const mongoLog = [
          '🍃 MongoDB (listings):',
          `   Ready State: ${this.getReadyStateLabel(mongoListingsStatus.readyState)}`,
          `   Configured Pool: ${mongoListingsStatus.configuredMinPool}-${mongoListingsStatus.configuredMaxPool}`,
          `   Total Connections: ${mongoListingsStatus.totalConnections}`,
          `   Active/Checked Out: ${mongoListingsStatus.activeConnections}${mongoListingsStatus.checkoutCount > 0 ? ` (${mongoListingsStatus.checkoutCount})` : ''}`,
          `   Available: ${mongoListingsStatus.availableConnections}`,
          `   Pending Operations: ${mongoListingsStatus.pendingOperations}`,
        ].join('\n');

        this.logger.log('\n' + mongoLog);
        this.fileLogger.logToFile(mongoLog, 'INFO');
      }

      // MongoDB Zendesk Status (if available)
      if (this.mongoZendesk) {
        const mongoZendeskStatus = this.getMongoDBConnectionStatus(
          this.mongoZendesk,
          'zendesk',
        );
        stats.mongodb.zendesk = mongoZendeskStatus;

        const mongoLog = [
          '🍃 MongoDB (zendesk):',
          `   Ready State: ${this.getReadyStateLabel(mongoZendeskStatus.readyState)}`,
          `   Configured Pool: ${mongoZendeskStatus.configuredMinPool}-${mongoZendeskStatus.configuredMaxPool}`,
          `   Total Connections: ${mongoZendeskStatus.totalConnections}`,
          `   Active/Checked Out: ${mongoZendeskStatus.activeConnections}${mongoZendeskStatus.checkoutCount > 0 ? ` (${mongoZendeskStatus.checkoutCount})` : ''}`,
          `   Available: ${mongoZendeskStatus.availableConnections}`,
          `   Pending Operations: ${mongoZendeskStatus.pendingOperations}`,
        ].join('\n');

        this.logger.log('\n' + mongoLog);
        this.fileLogger.logToFile(mongoLog, 'INFO');
      }

      // Log structured stats to file for easy parsing
      this.fileLogger.logConnectionStats(stats);

      this.logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
      this.fileLogger.logToFile('━'.repeat(80) + '\n', 'INFO');
    } catch (error) {
      const errorMsg = `Failed to log connection status: ${error.message}`;
      this.logger.error(errorMsg, error.stack);
      this.fileLogger.logToFile(errorMsg, 'ERROR');
    }
  }

  private getReadyStateLabel(state: number): string {
    const states: any = {
      0: '❌ Disconnected',
      1: '✅ Connected',
      2: '🔄 Connecting',
      3: '⏸️  Disconnecting',
    };
    return states[state] || `Unknown (${state})`;
  }

  /**
   * Manual endpoint to check connection health
   */
  async getConnectionHealth(): Promise<any> {
    const mysqlStatus = await this.getMySQLConnectionStatus();

    const result: any = {
      mysql: mysqlStatus,
      mongodb: {},
      timestamp: new Date().toISOString(),
    };

    if (this.mongoListings) {
      result.mongodb.listings = this.getMongoDBConnectionStatus(
        this.mongoListings,
        'listings',
      );
    }

    if (this.mongoZendesk) {
      result.mongodb.zendesk = this.getMongoDBConnectionStatus(
        this.mongoZendesk,
        'zendesk',
      );
    }

    return result;
  }
}
