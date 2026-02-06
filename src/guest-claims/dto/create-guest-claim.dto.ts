import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNumber,
  IsOptional,
  IsEnum,
  IsDateString,
} from 'class-validator';
import { ClaimStatus } from '../entities/guest-claim.entity';

export class CreateGuestClaimDto {
  @ApiProperty({ description: 'Reservation ID associated with the claim' })
  reservation_id: string | number;

  @ApiProperty({ description: 'Claim amount' })
  @IsNumber()
  amount: number;

  @ApiProperty({ description: 'Reason for the claim' })
  @IsString()
  reason: string;

  @ApiProperty({ description: 'Attached files or documents', required: false })
  @IsOptional()
  @IsString()
  attached?: string;

  @ApiProperty({ description: 'Expected resolution date', required: false })
  @IsOptional()
  @IsDateString()
  expected_date?: string;

  @ApiProperty({
    description: 'Current status of the claim',
    enum: ClaimStatus,
    default: ClaimStatus.OPEN,
  })
  @IsOptional()
  @IsEnum(ClaimStatus)
  status?: ClaimStatus;
}
