import {
  IsString,
  IsNumber,
  IsDateString,
  IsOptional,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class LineItemDto {
  @IsString()
  id: string;

  @IsString()
  description: string;

  @IsNumber()
  quantity: number;

  @IsNumber()
  price: number;
}

class InvoiceDto {
  @IsString()
  description: string;

  @IsString()
  reservation_id: string;

  @IsDateString()
  due_date: string;

  @IsString()
  currency: string;

  @IsNumber()
  tax_rate: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

class CustomerDto {
  @IsString()
  name: string;

  @IsString()
  email: string;

  @IsString()
  customer_id: string;
}

export class CreateInvoiceDto {
  @ValidateNested()
  @Type(() => CustomerDto)
  customer: CustomerDto;

  @ValidateNested()
  @Type(() => InvoiceDto)
  invoice: InvoiceDto;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LineItemDto)
  line_items: LineItemDto[];
}
