import {
  BadRequestException,
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'crypto';
import { Request, Response } from 'express';
import { Model, Types } from 'mongoose';
import { Observable, from, of, throwError } from 'rxjs';
import { catchError, mergeMap } from 'rxjs/operators';
import { IdempotencyKey } from '../../schemas/idempotencyKey.schema';
import { toUserObjectId } from '../utils/user-scope.util';

const MAX_KEY_LENGTH = 128;

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[k] = canonicalize((value as Record<string, unknown>)[k]);
    }
    return sorted;
  }
  return value;
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    @InjectModel(IdempotencyKey.name)
    private readonly idempotencyModel: Model<IdempotencyKey>,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const request = context.switchToHttp().getRequest<Request & { user?: { sub?: string } }>();
    const response = context.switchToHttp().getResponse<Response>();

    const rawHeader = request.headers['idempotency-key'];
    if (rawHeader === undefined) {
      return next.handle();
    }

    const key = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (typeof key !== 'string' || key.trim().length === 0 || key.length > MAX_KEY_LENGTH) {
      throw new BadRequestException('Invalid Idempotency-Key header');
    }

    const userId = request.user?.sub;
    if (!userId) {
      return next.handle();
    }

    const normalizedKey = key.trim();
    const routePath = (request.route as { path?: string } | undefined)?.path ?? request.path;
    const route = `${request.method}:${request.baseUrl}${routePath}`;
    const requestHash = createHash('sha256')
      .update(JSON.stringify(canonicalize(request.body ?? {})))
      .digest('hex');

    const userObjectId = toUserObjectId(userId);
    let recordId: Types.ObjectId | undefined;

    try {
      const created = await this.idempotencyModel.create({
        userId: userObjectId,
        key: normalizedKey,
        route,
        requestHash,
        status: 'in_progress',
      });
      recordId = created._id as Types.ObjectId;
    } catch (err: unknown) {
      const mongoErr = err as { code?: number };
      if (mongoErr?.code !== 11000) {
        throw err;
      }

      const existing = await this.idempotencyModel
        .findOne({ userId: userObjectId, key: normalizedKey, route })
        .lean()
        .exec();

      if (!existing) {
        throw new ConflictException('Idempotency key conflict; please retry');
      }

      if (existing.requestHash !== requestHash) {
        throw new ConflictException('Idempotency-Key was already used with a different request payload');
      }

      if (existing.status === 'in_progress') {
        throw new ConflictException('A request with this Idempotency-Key is currently in progress');
      }

      response.status(existing.statusCode ?? 200);
      response.setHeader('Idempotency-Replayed', 'true');
      return of(existing.responseBody);
    }

    return next.handle().pipe(
      mergeMap((data) =>
        from(
          this.idempotencyModel
            .updateOne(
              { _id: recordId },
              {
                $set: {
                  status: 'completed',
                  statusCode: response.statusCode,
                  responseBody: JSON.parse(JSON.stringify(data ?? null)),
                },
              },
            )
            .exec(),
        ).pipe(mergeMap(() => of(data))),
      ),
      catchError((err: unknown) =>
        from(this.idempotencyModel.deleteOne({ _id: recordId }).exec()).pipe(
          mergeMap(() => throwError(() => err)),
        ),
      ),
    );
  }
}
