import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { LedgerService } from './ledger.service';
import { AuthGuard } from '../../guards/jwt-auth.guard';
import { CurrentUserId } from '../../decorators/current-user.decorator';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe';
import {
  AllLedgerEntriesQueryDto,
  GetDateRangeReportDto,
  LedgerEntriesQueryDto,
} from './ledger.dto';

@Controller('ledger')
@UseGuards(AuthGuard)
export class LedgerController {
  constructor(private ledgerService: LedgerService) {}

  @Get('customer/:customerId/balance')
  async getCustomerBalance(
    @CurrentUserId() userId: string,
    @Param('customerId', ParseObjectIdPipe) customerId: string,
  ) {
    return this.ledgerService.getCustomerBalance(userId, customerId);
  }

  @Get('customer/:customerId/entries')
  async getCustomerLedgerEntries(
    @CurrentUserId() userId: string,
    @Param('customerId', ParseObjectIdPipe) customerId: string,
    @Query() query: LedgerEntriesQueryDto,
  ) {
    return this.ledgerService.getCustomerLedgerEntries(
      userId,
      customerId,
      query.page,
      query.limit,
      query.startDate ? new Date(query.startDate) : undefined,
      query.endDate ? new Date(query.endDate) : undefined,
    );
  }

  @Get('entries')
  async getAllLedgerEntries(
    @CurrentUserId() userId: string,
    @Query() query: AllLedgerEntriesQueryDto,
  ) {
    return this.ledgerService.getAllLedgerEntries(
      userId,
      query.page,
      query.limit,
      query.customerId,
      query.startDate ? new Date(query.startDate) : undefined,
      query.endDate ? new Date(query.endDate) : undefined,
    );
  }

  @Get('reports/date-range')
  async getDateRangeReport(
    @CurrentUserId() userId: string,
    @Query() { startDate, endDate }: GetDateRangeReportDto,
  ) {
    return this.ledgerService.getDateRangeReport(userId, new Date(startDate), new Date(endDate));
  }

  @Get('summary')
  async getLedgerSummary(@CurrentUserId() userId: string) {
    return this.ledgerService.getLedgerSummary(userId);
  }
}
