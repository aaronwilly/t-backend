import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsEnum, IsOptional, IsDateString } from 'class-validator';

export enum BlockReservationAction {
  UPDATE = 'update',
  DELETE = 'delete',
}

export class ManageBlockReservationDto {
  @ApiProperty({
    description: 'Block reservation ID to manage',
    example: 'BLK123456',
  })
  @IsString()
  reservationId: string;

  @ApiProperty({
    description: 'Action to perform on the block reservation',
    enum: BlockReservationAction,
    example: BlockReservationAction.UPDATE,
  })
  @IsEnum(BlockReservationAction)
  action: BlockReservationAction;

  @ApiPropertyOptional({
    description:
      'New start date for the reservation (required for update action)',
    example: '2024-01-15',
  })
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @ApiPropertyOptional({
    description:
      'New end date for the reservation (required for update action)',
    example: '2024-01-20',
  })
  @IsOptional()
  @IsDateString()
  dateTo?: string;
}
