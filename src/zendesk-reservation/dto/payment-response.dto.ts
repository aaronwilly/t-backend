import { ApiProperty } from '@nestjs/swagger';

export class PaymentItemDto {
  @ApiProperty({ description: 'Payment ID' })
  payment_id: string;

  @ApiProperty({ description: 'Payment status' })
  status: string;

  @ApiProperty({ description: 'Original payment amount (before refunds)' })
  amount: number;

  @ApiProperty({ description: 'Amount refunded' })
  amount_refunded: number;

  @ApiProperty({ description: 'Net amount (amount - amount_refunded)' })
  net_amount: number;

  @ApiProperty({ description: 'Payment processor' })
  processor: string;

  @ApiProperty({ description: 'Date payment was created' })
  date_created: string;
}

export class PaymentStatusSummaryDto {
  @ApiProperty({ description: 'Payment items for this status' })
  items: PaymentItemDto[];

  @ApiProperty({ description: 'Sum of original amounts (before refunds)' })
  sum_amount: number;

  @ApiProperty({ description: 'Sum of net amounts (after refunds)' })
  sum_net_amount: number;
}

export class ReservationPaymentsResponseDto {
  @ApiProperty({
    description: 'All payments for this reservation',
    type: [PaymentItemDto],
  })
  payments: PaymentItemDto[];

  @ApiProperty({
    description: 'Payments grouped by status with summaries',
    type: 'object',
    additionalProperties: true,
  })
  byStatus: Record<string, PaymentStatusSummaryDto>;

  @ApiProperty({
    description:
      'Total original amount for succeeded payments (before refunds)',
  })
  succeededSum: number;

  @ApiProperty({ description: 'Total original amount for failed payments' })
  failedSum: number;

  @ApiProperty({
    description:
      'Total net amount for succeeded payments (after refunds) - USE THIS VALUE',
  })
  succeededNetSum: number;

  @ApiProperty({
    description: 'Total net amount for failed payments (after refunds)',
  })
  failedNetSum: number;
}
