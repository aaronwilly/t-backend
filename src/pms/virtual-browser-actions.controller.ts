import {
  Controller,
  Post,
  Body,
  Query,
  ForbiddenException,
  Get,
  Put,
  UseGuards,
  Request,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { VirtualBrowserActionsHostawayService } from './virtualBrowserActions/hostawayActions.service';
import { keys } from 'src/configs/keys';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { UpdatePmsDirectAccessDto } from './dto/update-pms-direct-access.dto';

@ApiTags('VirtualPMS')
@Controller('virtual-browser-pms')
export class VirtualPMSController {
  constructor(
    private readonly virtualBrowserActionsHostawayService: VirtualBrowserActionsHostawayService,
  ) {}

  @Post('hostaway-login')
  async login(
    @Query('secret') secret: string,
    @Body('email') email: string,
    @Body('password') password: string,
  ) {
    if (secret !== keys.gptPricingAdminSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }
    return await this.virtualBrowserActionsHostawayService.login(
      email,
      password,
    );
  }

  @Post('hostaway-create-rule')
  async createRule(
    @Query('secret') secret: string,
    @Body()
    body: {
      email: string;
      channelId: number;
      title: string;
      pricingRules: Array<{
        ruleType: string;
        priceChange: number;
        priceChangeType: string;
        thresholdOne?: number;
        thresholdTwo?: number;
      }>;
      closedForCheckin?: string[];
    },
  ) {
    if (secret !== keys.gptPricingAdminSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }
    return await this.virtualBrowserActionsHostawayService.createSeasonalRule(
      body.email,
      body.channelId,
      body.title,
      body.pricingRules,
      body.closedForCheckin,
    );
  }

  @Post('hostaway-delete-rule')
  async deleteRule(
    @Query('secret') secret: string,
    @Body('email') email: string,
    @Body('seasonalRuleId') seasonalRuleId: number,
  ) {
    if (secret !== keys.gptPricingAdminSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }
    return await this.virtualBrowserActionsHostawayService.deleteRule(
      email,
      seasonalRuleId,
    );
  }

  @Post('hostaway-existing-rules')
  async getExistingRules(
    @Query('secret') secret: string,
    @Body()
    body: {
      email: string;
      channelId: number;
      offset?: number;
      limit?: number;
    },
  ) {
    if (secret !== keys.gptPricingAdminSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }
    return await this.virtualBrowserActionsHostawayService.getExistingRules(
      body.email,
      body.channelId,
      body.offset,
      body.limit,
    );
  }

  @Post('hostaway-assign-rule')
  async assignRule(
    @Query('secret') secret: string,
    @Body()
    body: {
      startDate: string;
      endDate: string;
      seasonalRuleId: number;
      channelId: number;
      listingId: string;
      email: string;
    },
  ) {
    if (secret !== keys.gptPricingAdminSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }
    return await this.virtualBrowserActionsHostawayService.assignRuleToListing({
      listingId: body.listingId,
      seasonalRuleId: Number(body.seasonalRuleId),
      channelId: Number(body.channelId),
      startDate: body.startDate,
      endDate: body.endDate,
      email: body.email,
    });
  }

  @Post('update-code')
  async updateCode(@Body() bodyData: any) {
    return await this.virtualBrowserActionsHostawayService.updateCode(bodyData);
  }

  @Get('pms-direct-access')
  async getDirectPmsAccessInfo() {
    return await this.virtualBrowserActionsHostawayService.getDirectPmsAccessInfo();
  }

  @UseGuards(JwtAuthGuard)
  @Put('pms-direct-access')
  async updateDirectPmsAccessInfo(
    @Body() updatePmsDirectAccessDto: UpdatePmsDirectAccessDto,
    @Request() request,
  ) {
    const usermail = request.user.email;
    return await this.virtualBrowserActionsHostawayService.updateDirectPmsAccessInfo(
      usermail,
      updatePmsDirectAccessDto,
    );
  }
}
