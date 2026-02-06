import {
  Controller,
  Post,
  Body,
  Get,
  Query,
  ForbiddenException,
  HttpStatus,
} from '@nestjs/common';
import {
  RequestDemoFormDto,
  RequestDemoFormQueryDto,
} from './dto/request-demo-form.dto';
import { RequestDemoFormService } from './formsService/request-demo-form.service';
import { keys } from 'src/configs/keys';
import { ApiResponse } from '@nestjs/swagger';

@Controller('forms')
export class FormsController {
  constructor(
    private readonly requestDemoFormService: RequestDemoFormService,
  ) {}

  @Post('request-demo')
  createRequestDemoForm(@Body() requestDemoFormDto: RequestDemoFormDto) {
    return this.requestDemoFormService.createRequestDemoForm(
      requestDemoFormDto,
    );
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'The request demo form has been successfully approved',
  })
  @Get('approve-request-demo')
  approveRequestDemoForm(@Query() query: RequestDemoFormQueryDto) {
    // If secret does not match, return 403 Forbidden
    if (query.secret !== keys.gptPricingAdminSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }

    return this.requestDemoFormService.approveRequestDemoForm(query.email);
  }
}
