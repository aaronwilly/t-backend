import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Headers,
  RawBodyRequest,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { keys } from 'src/configs/keys';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Post()
  create() {
    return this.notificationsService.create();
  }

  @Get()
  findAll() {
    return this.notificationsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.notificationsService.findOne(+id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    // @Body() updateNotificationDto: UpdateNotificationDto,
  ) {
    return this.notificationsService.update(+id);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.notificationsService.remove(+id);
  }

  @Post('slack')
  async sendSlackMessage(
    @Headers('x-auth-key') authKey: string,
    @Body() body: { message: string; channelName: string },
  ) {
    if (!authKey || authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }
    await this.notificationsService.sendMessageToChannel(
      body.message,
      body.channelName,
    );
    return { message: 'Message sent successfully' };
  }

  @Post('slack/table')
  async sendTableMessage(
    @Body()
    body: {
      channelName: string;
      data: Record<string, any>[];
      title?: string;
    },
  ) {
    const result = await this.notificationsService.sendTableMessage(
      body.channelName,
      body.data,
      body.title,
    );
    return {
      success: true,
      message: 'Table sent successfully',
      messageId: result.ok,
    };
  }

  @Post('slack/table/webhook')
  async postTableToSlack(
    @Body()
    body: {
      data: Record<string, any>[];
      title?: string;
      webhookUrl?: string;
    },
  ) {
    const result = await this.notificationsService.postTableToSlack(
      body.data,
      body.title,
      body.webhookUrl,
    );
    return {
      success: true,
      message: 'Table posted successfully',
      result,
    };
  }

  @Post('slack/interactive-endpoint')
  async handleSlackInteraction(
    @Headers('x-slack-signature') signature: string,
    @Headers('x-slack-request-timestamp') timestamp: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: any,
  ) {
    return this.notificationsService.handleSlackInteraction(
      signature,
      timestamp,
      req.rawBody,
      body,
    );
  }

  @Post('pricing-trigger/multi-unit/:multiUnitId')
  async queuePricingTriggerForMultiUnit(
    @Param('multiUnitId') multiUnitId: string,
  ) {
    return this.notificationsService.queuePricingTriggerJobsForMultiUnit(
      multiUnitId,
    );
  }
}
