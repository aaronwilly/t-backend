import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    const message = (
      exception instanceof HttpException
        ? exception.getResponse()
        : {
            message: 'Internal server error',
          }
    ) as {
      message: string;
    };

    const errorResponse = {
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      message: message,
    };

    // Log the exception
    this.logger.error(
      `Error: ${message?.message} \nStatus: ${status} \nPath: ${request.url} \nStack Trace: ${exception instanceof Error ? exception.stack : 'No stack trace available'}`,
    );

    // Send the response to the client
    response.status(status).json(errorResponse);
  }
}
