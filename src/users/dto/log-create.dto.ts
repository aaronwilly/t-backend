// log-create.dto.ts
import { ApiProperty } from '@nestjs/swagger';
import { LogStatus, LogTypes } from 'src/pms/schemas/logs.schema';

export class LogCreateDto {
  @ApiProperty({
    description: 'External listing ID',
    example: 'HA-123456',
  })
  listingId: string;

  @ApiProperty({
    description: 'Associated email address',
    example: 'user@example.com',
  })
  email: string;

  @ApiProperty({
    description: 'Log body',
    example: 'Trigger initialized',
  })
  log: string;

  @ApiProperty({
    description: 'Log level',
    example: '1',
  })
  level: string;

  @ApiProperty({
    description: 'Log status',
    enum: LogStatus,
    example: LogStatus.Info,
  })
  status: LogStatus;

  @ApiProperty({
    description: 'Log type',
    enum: LogTypes,
    example: LogTypes.PriceTrigger,
  })
  type: LogTypes;
}
