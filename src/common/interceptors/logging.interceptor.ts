import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const { method, url, body } = request;
    const now = Date.now();

    // Log incoming request
    this.logger.log(`→ ${method} ${url}`);

    // Log request body for POST/PATCH/PUT (never log auth route bodies)
    const isAuthRoute = url.startsWith('/api/auth') || url.startsWith('/auth');
    if (['POST', 'PATCH', 'PUT'].includes(method) && !isAuthRoute) {
      const sanitizedBody = this.sanitizeBody(body);
      this.logger.debug(`Request Body: ${JSON.stringify(sanitizedBody)}`);
    }

    return next.handle().pipe(
      tap({
        next: (data) => {
          const response = context.switchToHttp().getResponse();
          const { statusCode } = response;
          const duration = Date.now() - now;

          this.logger.log(`← ${method} ${url} ${statusCode} - ${duration}ms`);
        },
        error: (error) => {
          const duration = Date.now() - now;
          const status = error.status || 500;
          const isClientError = status >= 400 && status < 500;
          const log = isClientError
            ? this.logger.warn.bind(this.logger)
            : this.logger.error.bind(this.logger);
          log(`✗ ${method} ${url} ${status} - ${duration}ms - ${error.message}`);
        },
      }),
    );
  }

  private sanitizeBody(body: unknown): unknown {
    if (Array.isArray(body)) {
      return body.map((item) => this.sanitizeBody(item));
    }

    if (!body || typeof body !== 'object') {
      return body;
    }

    const sensitiveKeyPattern = /pass|token|secret|auth|cookie|key/i;
    const sanitized: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
      if (sensitiveKeyPattern.test(key)) {
        sanitized[key] = '***REDACTED***';
      } else {
        sanitized[key] = this.sanitizeBody(value);
      }
    }

    return sanitized;
  }
}
