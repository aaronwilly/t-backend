import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class FileLoggerService {
  private logsDir: string;
  private dbConnectionLogFile: string;

  constructor() {
    // Create logs directory if it doesn't exist
    this.logsDir = path.join(process.cwd(), 'logs');
    this.dbConnectionLogFile = path.join(this.logsDir, 'db-connections.log');

    if (!fs.existsSync(this.logsDir)) {
      fs.mkdirSync(this.logsDir, { recursive: true });
    }
  }

  /**
   * Log database connection information to file
   */
  logToFile(message: string, level: 'INFO' | 'WARN' | 'ERROR' = 'INFO') {
    const timestamp = new Date().toISOString();
    const logEntry = `[${timestamp}] [${level}] ${message}\n`;

    try {
      fs.appendFileSync(this.dbConnectionLogFile, logEntry, 'utf8');
    } catch (error) {
      console.error('Failed to write to log file:', error);
    }
  }

  /**
   * Log structured data (for connection stats)
   */
  logConnectionStats(stats: any) {
    const timestamp = new Date().toISOString();
    const logEntry = `[${timestamp}] [CONNECTION_STATS] ${JSON.stringify(stats, null, 2)}\n`;

    try {
      fs.appendFileSync(this.dbConnectionLogFile, logEntry, 'utf8');
    } catch (error) {
      console.error('Failed to write connection stats to log file:', error);
    }
  }

  /**
   * Rotate log file if it exceeds 10MB
   */
  rotateLogIfNeeded() {
    try {
      const stats = fs.statSync(this.dbConnectionLogFile);
      const fileSizeInMB = stats.size / (1024 * 1024);

      if (fileSizeInMB > 10) {
        const backupFile = path.join(
          this.logsDir,
          `db-connections-${Date.now()}.log`,
        );
        fs.renameSync(this.dbConnectionLogFile, backupFile);
        this.logToFile('Log file rotated due to size limit');

        // Keep only last 5 backup files
        this.cleanOldBackups();
      }
    } catch (error) {
      // File doesn't exist yet, no rotation needed
    }
  }

  /**
   * Clean old backup log files, keep only last 5
   */
  private cleanOldBackups() {
    try {
      const files = fs.readdirSync(this.logsDir);
      const backupFiles = files
        .filter(
          (file) => file.startsWith('db-connections-') && file.endsWith('.log'),
        )
        .map((file) => ({
          name: file,
          path: path.join(this.logsDir, file),
          time: fs.statSync(path.join(this.logsDir, file)).mtime.getTime(),
        }))
        .sort((a, b) => b.time - a.time);

      // Delete files beyond the 5 most recent
      if (backupFiles.length > 5) {
        backupFiles.slice(5).forEach((file) => {
          fs.unlinkSync(file.path);
          console.log(`Deleted old log backup: ${file.name}`);
        });
      }
    } catch (error) {
      console.error('Failed to clean old backup files:', error);
    }
  }

  /**
   * Get the path to the current log file
   */
  getLogFilePath(): string {
    return this.dbConnectionLogFile;
  }
}
