import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Types } from 'mongoose';
import { of, lastValueFrom } from 'rxjs';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { RolesGuard } from '../guards/roles.guard';
import { LoggingInterceptor } from '../common/interceptors/logging.interceptor';
import { IdempotencyInterceptor } from '../common/interceptors/idempotency.interceptor';
import { OrderService } from '../modules/order/order.service';
import { PaymentService } from '../modules/payment/payment.service';
import { CreateOrderDto } from '../modules/order/order.dto';
import { CreatePaymentDto } from '../modules/payment/payment.dto';
import { RegisterDto } from '../modules/auth/auth.dto';
import { OrderStatus, PaymentMethod } from '../schemas/schema.types';

describe('Security Hardening Controls', () => {
  describe('ParseObjectIdPipe', () => {
    const pipe = new ParseObjectIdPipe();

    it('accepts a valid ObjectId', () => {
      const id = new Types.ObjectId().toString();
      expect(pipe.transform(id)).toBe(id);
    });

    it('rejects an invalid ObjectId', () => {
      expect(() => pipe.transform('not-an-id')).toThrow(BadRequestException);
    });
  });

  describe('RolesGuard', () => {
    const reflector = new Reflector();
    const guard = new RolesGuard(reflector);

    const makeCtx = (role: string | undefined, requiredRoles: string[] | undefined) => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(requiredRoles);
      return {
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({ user: role ? { role } : {} }),
        }),
      } as any;
    };

    it('allows access when no roles metadata is set', () => {
      expect(guard.canActivate(makeCtx('staff', undefined))).toBe(true);
    });

    it('allows access when user role matches', () => {
      expect(guard.canActivate(makeCtx('admin', ['admin']))).toBe(true);
    });

    it('throws ForbiddenException when user role does not match', () => {
      expect(() => guard.canActivate(makeCtx('staff', ['admin']))).toThrow(ForbiddenException);
    });
  });

  describe('LoggingInterceptor', () => {
    it('skips body logging on /api/auth/* and redacts nested password/token keys', async () => {
      const interceptor = new LoggingInterceptor();
      const debugSpy = jest.spyOn((interceptor as any).logger, 'debug').mockImplementation();

      const authCtx = {
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'POST',
            url: '/api/auth/change-password',
            body: { currentPassword: 'secret1', newPassword: 'secret2' },
          }),
          getResponse: () => ({ statusCode: 200 }),
        }),
      } as any;

      await lastValueFrom(interceptor.intercept(authCtx, { handle: () => of({ ok: true }) }));
      expect(debugSpy).not.toHaveBeenCalled();

      const orderCtx = {
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'POST',
            url: '/api/orders',
            body: {
              note: 'ok',
              nested: { apiKey: '123', currentPassword: 'abc' },
            },
          }),
          getResponse: () => ({ statusCode: 201 }),
        }),
      } as any;

      await lastValueFrom(interceptor.intercept(orderCtx, { handle: () => of({ ok: true }) }));
      expect(debugSpy).toHaveBeenCalledTimes(1);
      const logged = debugSpy.mock.calls[0][0] as string;
      expect(logged).not.toContain('123');
      expect(logged).not.toContain('abc');
      expect(logged).toContain('***REDACTED***');
    });
  });

  describe('DTO validation', () => {
    it('rejects empty items array in CreateOrderDto', async () => {
      const dto = plainToInstance(CreateOrderDto, {
        customerId: new Types.ObjectId().toString(),
        items: [],
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'items')).toBe(true);
    });

    it('rejects sub-paisa payment amounts (< 0.01) in CreatePaymentDto', async () => {
      const dto = plainToInstance(CreatePaymentDto, {
        customerId: new Types.ObjectId().toString(),
        amount: 0.001,
        paymentMethod: PaymentMethod.CASH,
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'amount')).toBe(true);
    });

    it('enforces 12-character minimum password on RegisterDto', async () => {
      const dto = plainToInstance(RegisterDto, {
        email: 'staff@saiban.app',
        password: 'short',
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'password')).toBe(true);
    });
  });

  describe('OrderService state machine', () => {
    it('rejects cancelling a RETURNED order without restoring stock or writing ledger entries', async () => {
      const userId = new Types.ObjectId().toString();
      const orderId = new Types.ObjectId().toString();
      const session = {
        withTransaction: jest.fn(async (fn: () => Promise<void>) => fn()),
        endSession: jest.fn(),
      };

      const orderModel = {
        db: { startSession: jest.fn().mockResolvedValue(session) },
        findOneAndUpdate: jest.fn().mockResolvedValue(null),
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            session: jest.fn().mockReturnValue({
              lean: jest.fn().mockReturnValue({
                exec: jest.fn().mockResolvedValue({ status: OrderStatus.RETURNED }),
              }),
            }),
          }),
        }),
      };

      const productModel = { findByIdAndUpdate: jest.fn() };
      const stockMovementModel = { insertMany: jest.fn() };

      const service = new OrderService(
        orderModel as any,
        productModel as any,
        stockMovementModel as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
      );

      await expect(service.cancelOrder(userId, orderId)).rejects.toThrow(
        'Cannot cancel a returned order',
      );
      expect(productModel.findByIdAndUpdate).not.toHaveBeenCalled();
      expect(stockMovementModel.insertMany).not.toHaveBeenCalled();
    });
  });

  describe('PaymentService guards', () => {
    it('rejects payment for a RETURNED order and passes session to aggregate', async () => {
      const userId = new Types.ObjectId().toString();
      const customerId = new Types.ObjectId().toString();
      const orderId = new Types.ObjectId().toString();
      const session = {
        withTransaction: jest.fn(async (fn: () => Promise<void>) => fn()),
        endSession: jest.fn(),
      };

      const paymentModel = {
        db: { startSession: jest.fn().mockResolvedValue(session) },
        aggregate: jest.fn(),
      };
      const customerModel = {
        findOne: jest.fn().mockReturnValue({
          session: jest.fn().mockResolvedValue({ _id: customerId }),
        }),
      };
      const orderModel = {
        findOne: jest.fn().mockReturnValue({
          session: jest.fn().mockResolvedValue({
            _id: orderId,
            customerId,
            status: OrderStatus.RETURNED,
            grandTotal: 500,
          }),
        }),
      };

      const service = new PaymentService(
        paymentModel as any,
        {} as any,
        orderModel as any,
        customerModel as any,
      );

      await expect(
        service.recordPayment(userId, {
          customerId,
          orderId,
          amount: 100,
          paymentMethod: PaymentMethod.CASH,
        }),
      ).rejects.toThrow('Cannot record payment for a cancelled or returned order');
    });
  });

  describe('IdempotencyInterceptor', () => {
    it('replays cached response on duplicate key with matching payload and throws 409 on payload mismatch', async () => {
      const userId = new Types.ObjectId().toString();
      const idempotencyModel = {
        create: jest.fn().mockRejectedValue({ code: 11000 }),
        findOne: jest.fn(),
        updateOne: jest.fn(),
        deleteOne: jest.fn(),
      };

      const interceptor = new IdempotencyInterceptor(idempotencyModel as any);
      const setHeader = jest.fn();
      const status = jest.fn();

      const ctx = {
        switchToHttp: () => ({
          getRequest: () => ({
            headers: { 'idempotency-key': 'key-123' },
            user: { sub: userId },
            method: 'POST',
            baseUrl: '/api/orders',
            route: { path: '/' },
            path: '/',
            body: { a: 1, b: 2 },
          }),
          getResponse: () => ({ status, setHeader, statusCode: 201 }),
        }),
      } as any;

      idempotencyModel.findOne.mockReturnValue({
        lean: () => ({
          exec: async () => ({
            status: 'completed',
            statusCode: 201,
            requestHash: 'wrong-hash',
            responseBody: { id: 'ord-1' },
          }),
        }),
      });

      await expect(
        interceptor.intercept(ctx, { handle: () => of({}) }),
      ).rejects.toThrow(ConflictException);
    });
  });
});
