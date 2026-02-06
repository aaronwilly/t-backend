import {
  Body,
  Controller,
  Delete,
  Get,
  InternalServerErrorException,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { ZendeskKeycafeService } from './zendesk-keycafe.service';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import { AssignKeyDto, RemoveKeyDto } from './dto/keycafe.dto';
import {
  CreateKeyTagDto,
  UpdateKeyTagDto,
  BulkUpdateTagsDto,
  KeyTagResponseDto,
  AvailableTagsResponseDto,
  KeysWithTagsResponseDto,
} from './dto/key-tag.dto';

@ApiTags('Keycafe')
@Controller('zendesk-keycafe')
export class ZendeskKeycafeController {
  constructor(private readonly keycafeService: ZendeskKeycafeService) {}

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('boxes')
  @ApiOperation({ summary: 'Get all SmartBox bins' })
  @ApiResponse({
    status: 200,
    description: 'List of SmartBox bins returned successfully',
  })
  async getBoxes() {
    return this.keycafeService.getAllBoxes();
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Post('boxes/:binId/access')
  @ApiOperation({ summary: 'Access a SmartBox bin with a key ID' })
  @ApiParam({ name: 'binId', type: String, description: 'SmartBox Bin ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        keyId: { type: 'number', example: 123 },
      },
      required: ['keyId'],
    },
  })
  @ApiResponse({ status: 201, description: 'Box accessed successfully' })
  async openBox(
    @Param('binId') binId: string,
    @Body() { keyId }: { keyId: number },
  ) {
    return this.keycafeService.accessBox(binId, keyId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Post('boxes/:binId/release')
  @ApiOperation({ summary: 'Trigger SmartBox bin release' })
  @ApiParam({ name: 'binId', type: String, description: 'SmartBox Bin ID' })
  @ApiResponse({
    status: 200,
    description: 'Release command sent to bin successfully',
  })
  async releaseBox(@Param('binId') binId: string) {
    return this.keycafeService.releaseBox(binId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('boxes/:keyId/events')
  @ApiOperation({ summary: 'Get event logs for a specific key ID' })
  @ApiParam({
    name: 'keyId',
    type: String,
    description: 'Key ID to retrieve events for',
  })
  @ApiResponse({
    status: 200,
    description: 'Event logs retrieved successfully',
  })
  getKeyEvents(@Param('keyId') keyId: string) {
    return this.keycafeService.getEventForKey(+keyId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('boxes/release/:binId')
  @ApiOperation({ summary: 'Check release status for a specific bin' })
  @ApiParam({ name: 'binId', type: String, description: 'SmartBox Bin ID' })
  @ApiResponse({
    status: 200,
    description: 'Release status retrieved successfully',
  })
  getReleases(@Param('binId') binId: string) {
    return this.keycafeService.getAllReleases(binId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('boxes/keys/:keyId/details')
  @ApiOperation({ summary: 'Get detailed info about a specific key' })
  @ApiParam({ name: 'keyId', type: 'string' })
  @ApiResponse({ status: 200, description: 'Key details fetched' })
  getKeyDetails(@Param('keyId') keyId: string) {
    return this.keycafeService.getKeyDetails(keyId);
  }

  @Post('webhook')
  @ApiOperation({ summary: 'Webhook for keycafe events' })
  @ApiResponse({ status: 200, description: 'Webhook for keycafe events' })
  async keycafeWebhook(@Body() payload: any) {
    try {
      await this.keycafeService.saveEvent(payload);
      return { status: 200 };
    } catch (error) {
      console.error('Error saving Keycafe event:', error);
      throw new InternalServerErrorException('Failed to save Keycafe event');
    }
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('bins/:bin/events/:serial')
  @ApiOperation({ summary: 'Get all events for a given bin' })
  @ApiParam({ name: 'bin', type: String, description: 'Bin label like A-8' })
  @ApiResponse({ status: 200, description: 'Events fetched successfully' })
  async getEventsByBin(
    @Param('bin') bin: string,
    @Param('serial') serial: string,
  ) {
    return this.keycafeService.getEventsGroupedByBin(bin, serial);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Put('boxes/:binId/assign')
  @ApiOperation({ summary: 'Dropoff a key into a SmartBox bin' })
  @ApiParam({ name: 'binId', type: String, description: 'SmartBox Bin ID' })
  @ApiBody({ type: AssignKeyDto })
  @ApiResponse({ status: 200, description: 'Key assigned to bin successfully' })
  assignKeyToBox(@Param('binId') binId: string, @Body() body: AssignKeyDto) {
    return this.keycafeService.assignKeyToBox(binId, body);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Put('boxes/:binId/remove')
  @ApiOperation({ summary: 'Remove a key from a SmartBox bin' })
  @ApiParam({ name: 'binId', type: String, description: 'SmartBox Bin ID' })
  @ApiBody({ type: RemoveKeyDto })
  @ApiResponse({
    status: 200,
    description: 'Key removed from bin successfully',
  })
  removeKeyFromBox(@Param('binId') binId: string, @Body() body: RemoveKeyDto) {
    return this.keycafeService.removeKeyFromBox(binId, body);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Put('notes/:binId')
  updateBinNote(@Param('binId') binId: string, @Body() body: { note: string }) {
    return this.keycafeService.updateNote(binId, body.note);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('logs/listing/:internal_name')
  @ApiOperation({
    summary: 'Get Key Cafe logs for a listing/internal name',
    description:
      'Returns all Key Cafe events (pickups, dropoffs) associated with this internal name',
  })
  @ApiParam({
    name: 'internal_name',
    type: String,
    description: 'Internal name of the listing (e.g., BO1302T)',
    example: 'BO1302T',
  })
  @ApiResponse({
    status: 200,
    description: 'Key Cafe logs retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        internal_name: { type: 'string', example: 'BO1302T' },
        total: { type: 'number', example: 25 },
        events: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                enum: ['PICKUP', 'DROPOFF'],
                example: 'PICKUP',
              },
              dateCreated: { type: 'string', example: '2025-01-15T14:30:00Z' },
              bin: { type: 'string', example: 'A-8' },
              boxSerialNumber: { type: 'string', example: 'SN123456' },
              keyId: { type: 'number', example: 789 },
              keyName: { type: 'string', example: 'BO1302T' },
              userId: { type: 'number', example: 123 },
              userName: { type: 'string', example: 'John Doe' },
              userEmail: { type: 'string', example: 'john@example.com' },
            },
          },
        },
      },
    },
  })
  async getLogsForListing(@Param('internal_name') internal_name: string) {
    return this.keycafeService.getLogsByInternalName(internal_name);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('alerts')
  @ApiOperation({
    summary: 'Get Key Cafe alerts with pagination and filters',
    description:
      'Returns Key Cafe alerts (checkout missed, checkin key missing, vacant unit without key) with server-side pagination and filtering',
  })
  @ApiResponse({
    status: 200,
    description: 'Key Cafe alerts retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        alerts: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              _id: { type: 'string', example: '507f1f77bcf86cd799439011' },
              type: {
                type: 'string',
                enum: [
                  'CHECKOUT_MISSED',
                  'CHECKIN_KEY_MISSING',
                  'VACANT_UNIT_NO_KEY',
                ],
                example: 'VACANT_UNIT_NO_KEY',
              },
              reservation_id: {
                type: 'string',
                example: 'RES123',
                nullable: true,
              },
              internal_name: { type: 'string', example: 'BO1302T' },
              key_id: { type: 'number', example: 789 },
              message: { type: 'string', example: 'Vacant unit without key' },
              count: { type: 'number', example: 1 },
              city: { type: 'string', example: 'Boston' },
              building: { type: 'string', example: 'Tremont Tower' },
              createdAt: { type: 'string', example: '2025-01-15T16:00:00Z' },
              updatedAt: { type: 'string', example: '2025-01-15T16:00:00Z' },
            },
          },
        },
        pagination: {
          type: 'object',
          properties: {
            total: { type: 'number', example: 50 },
            page: { type: 'number', example: 1 },
            limit: { type: 'number', example: 25 },
            totalPages: { type: 'number', example: 2 },
          },
        },
      },
    },
  })
  async getAlerts(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('type')
    type?: 'CHECKOUT_MISSED' | 'CHECKIN_KEY_MISSING' | 'VACANT_UNIT_NO_KEY',
    @Query('status') status?: 'active' | 'resolved' | 'suppressed',
    @Query('search') search?: string,
    @Query('key_id') keyId?: number,
    @Query('internal_name') internalName?: string,
    @Query('reservation_id') reservationId?: string,
  ) {
    return this.keycafeService.getAlerts({
      page: page || 1,
      limit: limit || 25,
      type,
      status,
      search,
      keyId,
      internalName,
      reservationId,
    });
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('alerts/filter-options')
  @ApiOperation({
    summary: 'Get unique filter options for alerts',
    description:
      'Returns unique key IDs, properties, and reservation IDs for filtering',
  })
  @ApiResponse({
    status: 200,
    description: 'Filter options retrieved successfully',
  })
  async getAlertFilterOptions() {
    return this.keycafeService.getAlertFilterOptions();
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Put('alerts/:id/status')
  @ApiOperation({ summary: 'Update alert status' })
  @ApiParam({ name: 'id', description: 'Alert ID' })
  async updateAlertStatus(
    @Param('id') id: string,
    @Body()
    body: {
      status: 'active' | 'resolved' | 'suppressed';
      resolved_by?: string;
      notes?: string;
    },
  ) {
    return this.keycafeService.updateAlertStatus(
      id,
      body.status,
      body.resolved_by,
      body.notes,
    );
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Post('suppression-rules')
  @ApiOperation({
    summary: 'Create a suppression rule to prevent future alerts',
  })
  async createSuppressionRule(
    @Body()
    body: {
      alert_type:
        | 'CHECKOUT_MISSED'
        | 'CHECKIN_KEY_MISSING'
        | 'VACANT_UNIT_NO_KEY';
      internal_name?: string;
      key_id?: number;
      building?: string;
      city?: string;
      reason: string;
      created_by: string;
      expires_at?: Date;
    },
  ) {
    return this.keycafeService.createSuppressionRule(body);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('suppression-rules')
  @ApiOperation({ summary: 'Get all suppression rules' })
  async getSuppressionRules(@Query('active_only') activeOnly?: boolean) {
    return this.keycafeService.getSuppressionRules(activeOnly !== false);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Put('suppression-rules/:id')
  @ApiOperation({ summary: 'Update a suppression rule' })
  @ApiParam({ name: 'id', description: 'Rule ID' })
  async updateSuppressionRule(@Param('id') id: string, @Body() updates: any) {
    return this.keycafeService.updateSuppressionRule(id, updates);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Delete('suppression-rules/:id')
  @ApiOperation({ summary: 'Delete/deactivate a suppression rule' })
  @ApiParam({ name: 'id', description: 'Rule ID' })
  async deleteSuppressionRule(@Param('id') id: string) {
    return this.keycafeService.deleteSuppressionRule(id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('alerts/slack-settings')
  @ApiOperation({ summary: 'Get Slack notification settings' })
  async getSlackSettings() {
    const enabled = await this.keycafeService.isSlackEnabled();
    return { slack_enabled: enabled };
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Post('alerts/slack-toggle')
  @ApiOperation({ summary: 'Toggle Slack notifications for alerts' })
  async toggleSlackNotifications(@Body() body: { enabled: boolean }) {
    return this.keycafeService.toggleSlackNotifications(body.enabled);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('logs/reservation/:reservation_id')
  @ApiOperation({
    summary: 'Get Key Cafe logs for a reservation',
    description:
      'Returns Key Cafe events for the unit within the reservation time window',
  })
  @ApiParam({
    name: 'reservation_id',
    type: String,
    description: 'Reservation ID',
    example: '123456',
  })
  @ApiResponse({
    status: 200,
    description: 'Key Cafe logs for reservation retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        reservation_id: { type: 'string', example: '123456' },
        internal_name: { type: 'string', example: 'BO1302T' },
        date_from: { type: 'string', example: '2025-01-15' },
        date_to: { type: 'string', example: '2025-01-20' },
        total: { type: 'number', example: 4 },
        events: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['PICKUP', 'DROPOFF'] },
              dateCreated: { type: 'string' },
              bin: { type: 'string' },
              userName: { type: 'string' },
              userEmail: { type: 'string' },
            },
          },
        },
      },
    },
  })
  async getLogsForReservation(@Param('reservation_id') reservation_id: string) {
    return this.keycafeService.getLogsByReservation(reservation_id);
  }

  // ===============================
  // KEY TAG MANAGEMENT ENDPOINTS
  // ===============================

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Post('key-tags')
  @ApiOperation({ summary: 'Create or update tags for a key' })
  @ApiBody({ type: CreateKeyTagDto })
  @ApiResponse({
    status: 201,
    description: 'Key tags created/updated successfully',
    type: KeyTagResponseDto,
  })
  async createOrUpdateKeyTags(@Body() dto: CreateKeyTagDto) {
    return this.keycafeService.createOrUpdateKeyTags(dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Put('key-tags/:keyId')
  @ApiOperation({ summary: 'Update tags for a specific key' })
  @ApiParam({ name: 'keyId', type: Number, description: 'KeyCafe Key ID' })
  @ApiBody({ type: UpdateKeyTagDto })
  @ApiResponse({
    status: 200,
    description: 'Key tags updated successfully',
    type: KeyTagResponseDto,
  })
  async updateKeyTags(
    @Param('keyId') keyId: number,
    @Body() dto: UpdateKeyTagDto,
  ) {
    return this.keycafeService.updateKeyTags(+keyId, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('key-tags/:keyId')
  @ApiOperation({ summary: 'Get tags for a specific key' })
  @ApiParam({ name: 'keyId', type: Number, description: 'KeyCafe Key ID' })
  @ApiResponse({
    status: 200,
    description: 'Key tags retrieved successfully',
    type: KeyTagResponseDto,
  })
  async getKeyTags(@Param('keyId') keyId: number) {
    return this.keycafeService.getKeyTags(+keyId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('key-tags')
  @ApiOperation({ summary: 'Get all keys with their tags' })
  @ApiResponse({
    status: 200,
    description: 'All key tags retrieved successfully',
    type: KeysWithTagsResponseDto,
  })
  async getAllKeyTags(
    @Query('building') building?: string,
    @Query('city') city?: string,
    @Query('tag') tag?: string,
  ) {
    const keys = await this.keycafeService.getAllKeyTags({
      building,
      city,
      tag,
    });
    return {
      keys,
      total: keys.length,
    };
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('available-tags')
  @ApiOperation({ summary: 'Get all available tags in the system' })
  @ApiResponse({
    status: 200,
    description: 'Available tags retrieved successfully',
    type: AvailableTagsResponseDto,
  })
  async getAllAvailableTags() {
    const tags = await this.keycafeService.getAllAvailableTags();
    return { tags };
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Post('key-tags/bulk-update')
  @ApiOperation({ summary: 'Bulk update tags for multiple keys' })
  @ApiBody({ type: BulkUpdateTagsDto })
  @ApiResponse({
    status: 200,
    description: 'Tags updated successfully for multiple keys',
    schema: {
      type: 'object',
      properties: {
        updated: { type: 'number', description: 'Number of keys updated' },
      },
    },
  })
  async bulkUpdateTags(@Body() dto: BulkUpdateTagsDto) {
    return this.keycafeService.bulkUpdateTags(dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Delete('key-tags/:keyId')
  @ApiOperation({ summary: 'Delete tags for a key' })
  @ApiParam({ name: 'keyId', type: Number, description: 'KeyCafe Key ID' })
  @ApiResponse({
    status: 200,
    description: 'Key tags deleted successfully',
  })
  async deleteKeyTags(@Param('keyId') keyId: number) {
    await this.keycafeService.deleteKeyTags(+keyId);
    return { message: 'Key tags deleted successfully' };
  }

  // ===============================
  // KEY ISSUE MANAGEMENT ENDPOINTS
  // ===============================

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('key-issues')
  @ApiOperation({
    summary: 'Get all keys with issues',
    description:
      'Returns all keys that currently have an issue detected (ISSUE_1, ISSUE_2, ISSUE_3, ISSUE_4)',
  })
  @ApiResponse({
    status: 200,
    description: 'Keys with issues retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        keys: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              key_id: { type: 'number', example: 789 },
              internal_name: { type: 'string', example: 'BO1302T' },
              issue_code: { type: 'string', example: 'ISSUE_2' },
              issue_reason: {
                type: 'string',
                example: 'Key missing from box but unit is vacant',
              },
              issue_detected_at: {
                type: 'string',
                example: '2025-12-12T16:00:00Z',
              },
              last_checked_at: {
                type: 'string',
                example: '2025-12-12T17:00:00Z',
              },
              building: { type: 'string', example: 'Tremont Tower' },
              city: { type: 'string', example: 'Boston' },
              is_in_box: { type: 'boolean', example: false },
              reservation_id: {
                type: 'string',
                example: '144829346',
                nullable: true,
              },
            },
          },
        },
        total: { type: 'number', example: 15 },
      },
    },
  })
  async getKeysWithIssues(
    @Query('issue_code') issueCode?: string,
    @Query('building') building?: string,
    @Query('city') city?: string,
    @Query('in_box') inBox?: string,
  ) {
    const keys = await this.keycafeService.getKeysWithIssues({
      issueCode,
      building,
      city,
      inBox: inBox ? inBox === 'true' : undefined,
    });
    return {
      keys,
      total: keys.length,
    };
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('key-issues/statistics')
  @ApiOperation({
    summary: 'Get key issue statistics',
    description: 'Returns counts of issues by type, building, and city',
  })
  @ApiResponse({
    status: 200,
    description: 'Issue statistics retrieved successfully',
  })
  async getIssueStatistics() {
    return this.keycafeService.getIssueStatistics();
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Post('key-issues/rerun-check')
  @ApiOperation({
    summary: 'Manually trigger comprehensive key issue check',
    description:
      'Runs the key issue checker to detect and update all 4 issue types. Can check all keys or a specific key/property.',
  })
  @ApiResponse({
    status: 200,
    description: 'Key issue check completed successfully',
    schema: {
      type: 'object',
      properties: {
        totalKeysChecked: { type: 'number', example: 150 },
        issuesFound: { type: 'number', example: 8 },
        issuesResolved: { type: 'number', example: 3 },
        details: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              key_id: { type: 'number' },
              internal_name: { type: 'string' },
              is_in_box: { type: 'boolean' },
              issue_code: { type: 'string', nullable: true },
              issue_reason: { type: 'string', nullable: true },
              reservation_id: { type: 'string', nullable: true },
            },
          },
        },
      },
    },
  })
  async rerunKeyIssueCheck(
    @Body() body?: { key_id?: number; internal_name?: string },
  ) {
    // Import the automation service to call the method
    const automationService = this.keycafeService['keycafeAutomationService'];

    return automationService.checkAllKeyIssues(
      body?.key_id,
      body?.internal_name,
    );
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Put('key-issues/:keyId/clear')
  @ApiOperation({
    summary: 'Manually clear an issue from a key',
    description:
      'Clears the issue status from a key. Use this when you have manually resolved the issue.',
  })
  @ApiParam({ name: 'keyId', type: Number, description: 'KeyCafe Key ID' })
  @ApiResponse({
    status: 200,
    description: 'Issue cleared successfully',
  })
  async clearKeyIssue(
    @Param('keyId') keyId: number,
    @Body() body?: { resolved_by?: string },
  ) {
    await this.keycafeService.clearKeyIssue(+keyId, body?.resolved_by);
    return {
      message: 'Issue cleared successfully',
      key_id: +keyId,
    };
  }
}
