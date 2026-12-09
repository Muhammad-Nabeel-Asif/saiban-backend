import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, SchemaTypes, Types } from 'mongoose';

export type IdempotencyStatus = 'in_progress' | 'completed';

@Schema({ timestamps: true, collection: 'idempotency_keys' })
export class IdempotencyKey extends Document {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  key: string;

  @Prop({ required: true })
  route: string;

  @Prop({ required: true })
  requestHash: string;

  @Prop({ type: String, required: true, enum: ['in_progress', 'completed'], default: 'in_progress' })
  status: IdempotencyStatus;

  @Prop()
  statusCode?: number;

  @Prop({ type: SchemaTypes.Mixed })
  responseBody?: Record<string, unknown>;

  @Prop({ type: Date, default: Date.now, expires: 86400 })
  createdAt: Date;
}

export const IdempotencyKeySchema = SchemaFactory.createForClass(IdempotencyKey);
IdempotencyKeySchema.index({ userId: 1, key: 1, route: 1 }, { unique: true });
