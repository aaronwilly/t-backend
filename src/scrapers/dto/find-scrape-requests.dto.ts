import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ScrapeRequestStatus } from '../schemas/scrape-request.schema';

export class FindScrapeRequestsDto {
  @ApiPropertyOptional({ enum: ScrapeRequestStatus })
  @IsOptional()
  @IsEnum(ScrapeRequestStatus)
  status?: ScrapeRequestStatus;

  @ApiPropertyOptional({
    minimum: 1,
    default: 1,
    description: 'Page number',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 100,
    default: 10,
    description: 'Number of items per page',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  limit?: number = 10;
}
