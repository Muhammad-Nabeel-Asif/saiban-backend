import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsMongoId, IsNotEmpty, IsOptional, Max, Min } from 'class-validator';

export class GetDateRangeReportDto {
  @IsNotEmpty()
  @IsISO8601()
  startDate: string;

  @IsNotEmpty()
  @IsISO8601()
  endDate: string;
}

export class LedgerEntriesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 10;

  @IsOptional()
  @IsISO8601()
  startDate?: string;

  @IsOptional()
  @IsISO8601()
  endDate?: string;
}

export class AllLedgerEntriesQueryDto extends LedgerEntriesQueryDto {
  @IsOptional()
  @IsMongoId()
  customerId?: string;
}
