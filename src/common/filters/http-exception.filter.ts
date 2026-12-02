import {
  ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const status = exception instanceof HttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;
    const body = exception instanceof HttpException ? exception.getResponse() : null;

    if (status >= 500) {
      this.logger.error(`Unhandled error on ${request.method} ${request.url}`, exception instanceof Error ? exception.stack : String(exception));
    }

    const message = typeof body === 'object' && body && 'message' in body
      ? (body as { message: unknown }).message
      : status === 500 ? 'Internal server error' : body;

    response.status(status).json({
      statusCode: status,
      error: status === 500 ? 'Internal Server Error' : undefined,
      message,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
