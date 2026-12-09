import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  BalanceAdjustmentDto,
  CreateCustomerDto,
  CustomerQueryDto,
  UpdateCustomerDto,
} from './customer.dto';
import { CustomerService } from './customer.service';
import { AuthGuard } from '../../guards/jwt-auth.guard';
import { RolesGuard } from '../../guards/roles.guard';
import { Roles } from '../../decorators/roles.decorator';
import { CurrentUserId } from '../../decorators/current-user.decorator';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe';
import { IdempotencyInterceptor } from '../../common/interceptors/idempotency.interceptor';
import { LedgerService } from '../ledger/ledger.service';

@Controller('customers')
@UseGuards(AuthGuard)
export class CustomerController {
  constructor(
    private readonly customerService: CustomerService,
    private readonly ledgerService: LedgerService,
  ) {}

  @Post()
  create(@CurrentUserId() userId: string, @Body() dto: CreateCustomerDto) {
    return this.customerService.create(userId, dto);
  }

  @Get()
  findAll(@CurrentUserId() userId: string, @Query() query: CustomerQueryDto) {
    return this.customerService.findAll(userId, query);
  }

  @Get(':id')
  findOne(@CurrentUserId() userId: string, @Param('id', ParseObjectIdPipe) id: string) {
    return this.customerService.findOne(userId, id);
  }

  @Patch(':id')
  update(
    @CurrentUserId() userId: string,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customerService.update(userId, id, dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles('admin')
  remove(@CurrentUserId() userId: string, @Param('id', ParseObjectIdPipe) id: string) {
    return this.customerService.remove(userId, id);
  }

  @Post(':id/balance-adjustments')
  @UseInterceptors(IdempotencyInterceptor)
  adjustBalance(
    @CurrentUserId() userId: string,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: BalanceAdjustmentDto,
  ) {
    return this.customerService.adjustBalance(userId, id, dto);
  }

  @Get(':id/orders')
  getOrders(
    @CurrentUserId() userId: string,
    @Param('id', ParseObjectIdPipe) id: string,
    @Query() query: CustomerQueryDto,
  ) {
    return this.customerService.getOrderHistory(userId, id, query.page, query.limit);
  }

  @Get(':id/transactions')
  getTransactions(
    @CurrentUserId() userId: string,
    @Param('id', ParseObjectIdPipe) id: string,
    @Query() query: CustomerQueryDto,
  ) {
    return this.customerService.getTransactionHistory(userId, id, query.page, query.limit);
  }

  @Get(':id/balance')
  async getBalance(@CurrentUserId() userId: string, @Param('id', ParseObjectIdPipe) id: string) {
    const balance = await this.ledgerService.getCustomerBalance(userId, id);
    return { customerId: id, balance };
  }
}
