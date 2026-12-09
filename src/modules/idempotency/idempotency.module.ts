import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IdempotencyKey, IdempotencyKeySchema } from '../../schemas/idempotencyKey.schema';
import { IdempotencyInterceptor } from '../../common/interceptors/idempotency.interceptor';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([{ name: IdempotencyKey.name, schema: IdempotencyKeySchema }]),
  ],
  providers: [IdempotencyInterceptor],
  exports: [IdempotencyInterceptor, MongooseModule],
})
export class IdempotencyModule {}
