import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  ZendeskTicket,
  ZendeskTicketDocument,
} from 'src/zendesk-comments/schemas/zendesk-tickets.schema';
import {
  ZendeskComment,
  ZendeskCommentDocument,
} from 'src/zendesk-comments/schemas/zendesk-comments.schema';
import {
  ZendeskUser,
  ZendeskUserDocument,
} from 'src/zendesk-user/schemas/zendesk-users.schema';
import {
  AgentTicketsResponseDto,
  TimePeriodFilter,
} from './dto/agent-tickets.dto';

@Injectable()
export class AgentTicketsService {
  private readonly logger = new Logger(AgentTicketsService.name);

  constructor(
    @InjectModel(ZendeskTicket.name, 'zendesk')
    private zendeskTicketModel: Model<ZendeskTicketDocument>,
    @InjectModel(ZendeskComment.name, 'zendesk')
    private zendeskCommentModel: Model<ZendeskCommentDocument>,
    @InjectModel(ZendeskUser.name, 'zendesk')
    private zendeskUserModel: Model<ZendeskUserDocument>,
  ) {}

  /**
   * Get agent tickets with issue_solved = False count
   * Groups tickets by agent and counts those with issue_solved = False
   * Gets agents from assignee_id if available, otherwise from comments (last agent comment per ticket)
   * An agent is a ZendeskUser with role != "end-user"
   * @param period - Time period filter (last_7_days, last_month, last_year, or undefined for all)
   * @returns Array of agent names and their unsolved ticket counts
   */
  async getUnsolvedCounts(
    period?: TimePeriodFilter,
  ): Promise<AgentTicketsResponseDto[]> {
    try {
      // Build ticket match filter
      const ticketMatchFilter: any = {
        $or: [
          { issue_solved: false },
          { issue_solved: { $exists: false } },
          { issue_solved: null },
        ],
      };

      // Calculate date filter based on period if provided
      if (period) {
        const now = new Date();
        const endDate = new Date(now);
        endDate.setHours(23, 59, 59, 999); // End of today
        let startDate: Date;

        switch (period) {
          case TimePeriodFilter.LAST_7_DAYS:
            // 7 days ago from today
            startDate = new Date(endDate);
            startDate.setTime(endDate.getTime() - 7 * 24 * 60 * 60 * 1000);
            startDate.setHours(0, 0, 0, 0); // Start of that day
            break;
          case TimePeriodFilter.LAST_MONTH:
            // 30 days ago from today
            startDate = new Date(endDate);
            startDate.setTime(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);
            startDate.setHours(0, 0, 0, 0); // Start of that day
            break;
          case TimePeriodFilter.LAST_YEAR:
            // 365 days ago from today
            startDate = new Date(endDate);
            startDate.setTime(endDate.getTime() - 365 * 24 * 60 * 60 * 1000);
            startDate.setHours(0, 0, 0, 0); // Start of that day
            break;
          default:
            break;
        }

        if (startDate) {
          // Only use $gte (greater than or equal) - this includes everything from startDate to now
          // No need for $lte since we want everything up to today
          ticketMatchFilter.created_at = {
            $gte: startDate,
          };

          this.logger.log(
            `Date filter: from ${startDate.toISOString()} to now (period: ${period})`,
          );
        }
      }

      // Get unsolved ticket IDs using aggregation (no limit - date filter naturally limits)
      // Remove limit to ensure we get all tickets in the date range
      const ticketIdResults = await this.zendeskTicketModel.aggregate(
        [
          {
            $match: ticketMatchFilter,
          },
          {
            $project: {
              _id: 0,
              id: 1,
            },
          },
          // No $limit - get all tickets matching the date filter
        ],
        {
          allowDiskUse: true,
          maxTimeMS: 30000,
        },
      );

      if (ticketIdResults.length === 0) {
        this.logger.log('No unsolved tickets found');
        return [];
      }

      const ticketIds = ticketIdResults.map((t) => t.id);
      this.logger.log(
        `Found ${ticketIds.length} unsolved tickets for period: ${period || 'all'}`,
      );

      // Batch process if too many tickets (MongoDB $in has practical limits)
      const BATCH_SIZE = 2000;
      let commentResults: any[] = [];

      for (let i = 0; i < ticketIds.length; i += BATCH_SIZE) {
        const batch = ticketIds.slice(i, i + BATCH_SIZE);
        this.logger.log(
          `Processing comment batch ${Math.floor(i / BATCH_SIZE) + 1} of ${Math.ceil(ticketIds.length / BATCH_SIZE)}`,
        );

        const batchResults = await this.zendeskCommentModel.aggregate(
          [
            {
              $match: {
                ticket_id: { $in: batch },
              },
            },
            {
              $lookup: {
                from: 'zendeskusers',
                localField: 'author_id',
                foreignField: '_id',
                as: 'author',
              },
            },
            {
              $unwind: {
                path: '$author',
                preserveNullAndEmptyArrays: false,
              },
            },
            {
              $match: {
                'author.role': { $exists: true, $ne: 'end-user' },
              },
            },
            {
              $sort: { ticket_id: 1, created_at: -1 },
            },
            {
              $group: {
                _id: '$ticket_id',
                latest_comment: { $first: '$$ROOT' },
              },
            },
            {
              $group: {
                _id: '$latest_comment.author_id',
                agent_name: { $first: '$latest_comment.author.name' },
                unsolved_tickets_count: { $sum: 1 },
              },
            },
            {
              $project: {
                _id: 0,
                agent_name: 1,
                unsolved_tickets_count: 1,
              },
            },
          ],
          {
            allowDiskUse: true,
            maxTimeMS: 30000,
          },
        );

        commentResults.push(...batchResults);
      }

      // Merge duplicate agents from different batches
      const commentAgentCounts = new Map<string, number>();
      for (const result of commentResults) {
        const agentName = result.agent_name || 'Unknown Agent';
        commentAgentCounts.set(
          agentName,
          (commentAgentCounts.get(agentName) || 0) +
            result.unsolved_tickets_count,
        );
      }

      // Convert back to array format
      commentResults = Array.from(commentAgentCounts.entries()).map(
        ([name, count]) => ({
          agent_name: name,
          unsolved_tickets_count: count,
        }),
      );

      this.logger.log(`Found ${commentResults.length} agents from comments`);

      // Also get agents from assignee_id for tickets that have it (batched)
      let assigneeResults: any[] = [];
      for (let i = 0; i < ticketIds.length; i += BATCH_SIZE) {
        const batch = ticketIds.slice(i, i + BATCH_SIZE);

        const batchAssigneeResults = await this.zendeskTicketModel
          .aggregate(
            [
              {
                $match: {
                  id: { $in: batch },
                  assignee_id: { $exists: true, $ne: null },
                },
              },
              {
                $lookup: {
                  from: 'zendeskusers',
                  localField: 'assignee_id',
                  foreignField: '_id',
                  as: 'assignee',
                },
              },
              {
                $unwind: {
                  path: '$assignee',
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $match: {
                  'assignee.role': { $exists: true, $ne: 'end-user' },
                },
              },
              {
                $group: {
                  _id: '$assignee._id',
                  agent_name: { $first: '$assignee.name' },
                  unsolved_tickets_count: { $sum: 1 },
                },
              },
              {
                $project: {
                  _id: 0,
                  agent_name: 1,
                  unsolved_tickets_count: 1,
                },
              },
            ],
            {
              allowDiskUse: true,
              maxTimeMS: 20000,
            },
          )
          .catch((err) => {
            this.logger.warn(
              'Error getting assignee batch results:',
              err.message,
            );
            return [];
          });

        assigneeResults.push(...batchAssigneeResults);
      }

      // Merge duplicate agents from different batches
      const assigneeAgentCounts = new Map<string, number>();
      for (const result of assigneeResults) {
        const agentName = result.agent_name || 'Unknown Agent';
        assigneeAgentCounts.set(
          agentName,
          (assigneeAgentCounts.get(agentName) || 0) +
            result.unsolved_tickets_count,
        );
      }

      // Convert back to array format
      assigneeResults = Array.from(assigneeAgentCounts.entries()).map(
        ([name, count]) => ({
          agent_name: name,
          unsolved_tickets_count: count,
        }),
      );

      this.logger.log(`Found ${assigneeResults.length} agents from assignees`);

      // Merge results - use agent name as key
      const agentCounts = new Map<string, { name: string; count: number }>();

      // Process comment results first (more reliable)
      for (const result of commentResults) {
        const agentName = result.agent_name || 'Unknown Agent';
        agentCounts.set(agentName, {
          name: agentName,
          count:
            (agentCounts.get(agentName)?.count || 0) +
            result.unsolved_tickets_count,
        });
      }

      // Add assignee results (only if not already counted from comments)
      for (const result of assigneeResults) {
        const agentName = result.agent_name || 'Unknown Agent';
        if (!agentCounts.has(agentName)) {
          agentCounts.set(agentName, {
            name: agentName,
            count: result.unsolved_tickets_count,
          });
        }
      }

      // Convert to array and sort
      const finalResult = Array.from(agentCounts.values())
        .map((agent) => ({
          agent_name: agent.name,
          unsolved_tickets_count: agent.count,
        }))
        .sort((a, b) => b.unsolved_tickets_count - a.unsolved_tickets_count);

      this.logger.log(
        `Returning ${finalResult.length} agents with unsolved tickets`,
      );
      return finalResult;
    } catch (error) {
      this.logger.error('Error in getUnsolvedCounts:', error);
      throw error;
    }
  }
}
