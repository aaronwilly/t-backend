import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/**
 * Interceptor to set MySQL session variables for change log context
 *
 * This interceptor sets @change_log_user and @change_log_source session variables
 * that the database triggers can use to populate the changed_by and source fields.
 *
 * Usage:
 * @UseInterceptors(ChangeLogInterceptor)
 * async updateSomething() { ... }
 */
@Injectable()
export class ChangeLogInterceptor implements NestInterceptor {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<any>> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const source = this.getSourceFromRoute(context);

    // Set MySQL session variables that triggers can read
    try {
      if (user?.email) {
        await this.dataSource.query('SET @change_log_user = ?', [user.email]);
      }

      if (source) {
        await this.dataSource.query('SET @change_log_source = ?', [source]);
      }
    } catch (error) {
      // Don't fail the request if we can't set session variables
      console.error('Failed to set change log context:', error.message);
    }

    return next.handle().pipe(
      tap(() => {
        // Clean up session variables after request
        try {
          this.dataSource.query('SET @change_log_user = NULL');
          this.dataSource.query('SET @change_log_source = NULL');
        } catch (error) {
          // Ignore cleanup errors
        }
      }),
    );
  }

  private getSourceFromRoute(context: ExecutionContext): string {
    try {
      const className = context.getClass().name;
      const handlerName = context.getHandler().name;
      return `${className}.${handlerName}`;
    } catch {
      return 'unknown_source';
    }
  }
}
