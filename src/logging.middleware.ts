// logging.middleware.ts
import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { Environment, keys } from './configs/keys';

@Injectable()
export class LoggingMiddleware implements NestMiddleware {
  private readonly logger = new Logger(LoggingMiddleware.name);
  private readonly isDevelopment = keys.environment === Environment.Development;

  use(req: Request, res: Response, next: NextFunction) {
    // Skip logging if in development
    if (true) {
      return next();
    }

    // Log request details
    const { method, originalUrl, body, query, params } = req;
    this.logger.log(`Incoming Request: ${method} ${originalUrl}`);
    this.logger.debug({
      body,
      query,
      params,
    });

    // Capture response body
    let responseBody: any;
    const originalSend = res.send;
    const originalJson = res.json;

    res.send = function (body: any) {
      responseBody = body;
      return originalSend.call(this, body);
    };

    res.json = function (body: any) {
      responseBody = body;
      return originalJson.call(this, body);
    };

    // Log response when finished
    res.on('finish', () => {
      const { statusCode } = res;
      this.logger.log(
        `Outgoing Response: ${statusCode} ${method} ${originalUrl}`,
      );
      this.logger.debug({ body: responseBody });
    });

    next();
  }
}
