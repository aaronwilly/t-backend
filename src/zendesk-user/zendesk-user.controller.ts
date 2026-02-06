import {
  Body,
  Controller,
  ForbiddenException,
  HttpStatus,
  Post,
  Request,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { keys } from 'src/configs/keys';
import { ZendeskUserService } from './zendesk-user.service';
import { AddZendeskUserDto } from './dto/add-zendesk-user.dto';
import { ApiResponse } from '@nestjs/swagger';
import { AddZendeskUserResponseDto } from './dto/add-zendesk-user-response.dto';

@Controller('zendesk-users')
export class ZendeskUserController {
  constructor(private readonly zendeskUserService: ZendeskUserService) {}

  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'The user has been successfully fetched and updated',
    type: AddZendeskUserResponseDto,
  })
  @Post()
  create(
    @Body() zendeskUserDto: AddZendeskUserDto,
    @Request() req,
  ): ReturnType<ZendeskUserService['fetchAndUpdateUser']> {
    const secret = req.headers['secret'];
    // If secret does not match, return 403 Forbidden
    if (secret !== keys.zendeskCommentSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }

    const response = this.zendeskUserService.fetchAndUpdateUser(
      zendeskUserDto.account_id,
    );

    return response;
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Zendesk user identities processed successfully',
  })
  @Post(':zendeskUserId/process-identities')
  async processIdentities(
    @Param('zendeskUserId', ParseIntPipe) zendeskUserId: number,
    @Request() req,
  ): Promise<ReturnType<ZendeskUserService['processZendeskUserIdentities']>> {
    const secret = req.headers['secret'];
    // If secret does not match, return 403 Forbidden
    if (secret !== keys.zendeskCommentSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }

    return this.zendeskUserService.processZendeskUserIdentities(zendeskUserId);
  }
}
