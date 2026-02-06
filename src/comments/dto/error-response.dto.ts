import { ApiProperty } from '@nestjs/swagger';

export class ErrorResponseDto {
  @ApiProperty({ description: 'HTTP status code' })
  statusCode: number;

  @ApiProperty({ description: 'Error message' })
  message: string;

  @ApiProperty({ description: 'Detailed error information', required: false })
  details?: any;

  @ApiProperty({ description: 'Timestamp of the error' })
  timestamp: string;

  @ApiProperty({ description: 'Request path where error occurred' })
  path: string;
}

export class ValidationErrorDto extends ErrorResponseDto {
  @ApiProperty({ description: 'Validation error details', type: [String] })
  details: string[];
}
