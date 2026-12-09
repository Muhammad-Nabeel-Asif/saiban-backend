import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '../../guards/jwt-auth.guard';
import { RolesGuard } from '../../guards/roles.guard';
import { Roles } from '../../decorators/roles.decorator';
import { CurrentUserId } from '../../decorators/current-user.decorator';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe';
import { IdempotencyInterceptor } from '../../common/interceptors/idempotency.interceptor';
import { OrderService } from './order.service';
import { CreateOrderDto, OrderQueryDto } from './order.dto';

@Controller('orders')
@UseGuards(AuthGuard)
export class OrderController {
  constructor(private orderService: OrderService) {}

  @Post()
  @UseInterceptors(IdempotencyInterceptor)
  create(@CurrentUserId() userId: string, @Body() createOrderDto: CreateOrderDto) {
    return this.orderService.create(userId, createOrderDto);
  }

  @Get()
  findAll(@CurrentUserId() userId: string, @Query() query: OrderQueryDto) {
    return this.orderService.findAll(userId, query);
  }

  @Get(':id')
  findOne(@CurrentUserId() userId: string, @Param('id', ParseObjectIdPipe) id: string) {
    return this.orderService.findOne(userId, id);
  }

  @Patch(':id/confirm')
  confirm(@CurrentUserId() userId: string, @Param('id', ParseObjectIdPipe) id: string) {
    return this.orderService.confirmOrder(userId, id);
  }

  @Patch(':id/cancel')
  cancel(@CurrentUserId() userId: string, @Param('id', ParseObjectIdPipe) id: string) {
    return this.orderService.cancelOrder(userId, id);
  }

  @Patch(':id/return')
  returnOrder(@CurrentUserId() userId: string, @Param('id', ParseObjectIdPipe) id: string) {
    return this.orderService.returnOrder(userId, id);
  }

  @Post('backfill-invoice-numbers')
  @UseGuards(RolesGuard)
  @Roles('admin')
  backfillInvoiceNumbers(@CurrentUserId() userId: string) {
    return this.orderService.backfillInvoiceNumbers(userId);
  }
}
