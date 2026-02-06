import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  ZendeskTicket,
  ZendeskTicketDocument,
} from 'src/zendesk-comments/schemas/zendesk-tickets.schema';
import { ZendeskReservationsService } from 'src/zendesk-reservation/zendesk-reservation.service';

@Injectable()
export class AgentAnalyticsService {
  constructor(
    @InjectModel(ZendeskTicket.name, 'zendesk')
    private readonly zendeskTicketModel: Model<ZendeskTicketDocument>,
    private readonly zendeskReservationsService: ZendeskReservationsService,
  ) {}

  /**
   * Helper to extract the sentiment score for the ticket's main_agent from the
   * host_friendliness_scores JSON field on a ticket document.
   * Only the entry matching main_agent is considered.
   */
  private extractMainAgentSentiment(ticket: any): number | null {
    const agentName = (ticket as any)?.main_agent;
    if (!agentName) {
      return null;
    }

    let scores: any = (ticket as any)?.host_friendliness_scores;
    if (scores === undefined || scores === null) {
      return null;
    }

    // If stored as a JSON string, attempt to parse
    if (typeof scores === 'string') {
      try {
        scores = JSON.parse(scores);
      } catch {
        return null;
      }
    }

    if (typeof scores !== 'object' || scores === null) {
      return null;
    }

    const raw = scores?.[agentName];
    if (raw === undefined || raw === null) {
      return null;
    }

    const numeric = parseFloat(String(raw));
    return Number.isNaN(numeric) ? null : numeric;
  }

  /**
   * Get list of all unique main_agent values in the collection.
   */
  async getUniqueMainAgents(): Promise<string[]> {
    const agents = await this.zendeskTicketModel.distinct('main_agent', {
      main_agent: { $exists: true, $ne: null },
    });

    // Ensure we only return strings and remove any falsy values
    return (agents || []).filter(
      (a): a is string => typeof a === 'string' && a.trim() !== '',
    );
  }

  /**
   * For a given main_agent, compute efficiency:
   * issue_solved: true / total tickets for that agent.
   */
  async getAgentEfficiency(agent: string) {
    const query = { main_agent: agent };

    const [totalTickets, solvedTickets] = await Promise.all([
      this.zendeskTicketModel.countDocuments(query),
      this.zendeskTicketModel.countDocuments({
        ...query,
        issue_solved: true,
      }),
    ]);

    const efficiency = totalTickets > 0 ? solvedTickets / totalTickets : 0;

    return {
      agent,
      totalTickets,
      solvedTickets,
      efficiency,
    };
  }

  /**
   * Get global totals of solved and unsolved tickets across the collection.
   * Only tickets where issue_solved exists are counted:
   * - totalTickets: issue_solved exists (true or false)
   * - solvedTickets: issue_solved === true
   * - unsolvedTickets: issue_solved === false
   */
  async getGlobalSolvedAndUnsolvedTickets() {
    const [totalTickets, solvedTickets, unsolvedTickets] = await Promise.all([
      this.zendeskTicketModel.countDocuments({
        issue_solved: { $exists: true },
      }),
      this.zendeskTicketModel.countDocuments({ issue_solved: true }),
      this.zendeskTicketModel.countDocuments({ issue_solved: false }),
    ]);

    return {
      totalTickets,
      solvedTickets,
      unsolvedTickets,
    };
  }

  async getCurrentOpenTicketsSummary() {
    const statusFilter = [2, 3, 4, 5];

    const aggregation = await this.zendeskTicketModel.aggregate<{
      _id: number;
      count: number;
    }>([
      {
        $match: {
          status: { $in: statusFilter },
        },
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]);

    const byStatus: Record<string, number> = {};
    let totalOpenTickets = 0;

    for (const row of aggregation) {
      const key = String(row._id);
      byStatus[key] = row.count;
      totalOpenTickets += row.count;
    }

    return {
      totalOpenTickets,
      byStatus,
    };
  }

  async getTicketsWithFactsNeedingAnswers() {
    const tickets = await this.zendeskTicketModel
      .find(
        {
          $or: [
            { facts_need_answer: { $exists: true, $ne: [] } },
            { new_facts: { $exists: true, $ne: [] } },
          ],
        },
        {
          id: 1,
          reservation_id: 1,
          created_at: 1,
          last_comment_at: 1,
          facts_need_answer: 1,
          new_facts: 1,
          requester_id: 1,
          requester_name: 1,
          requester_email: 1,
          processed_for_facts: 1,
        },
      )
      .populate('requester_id', { id: 1, name: 1, email: 1 })
      .lean();

    const reservationIds = Array.from(
      new Set(
        tickets
          .map((t: any) => t?.reservation_id)
          .filter((id) => id !== null && id !== undefined)
          .map((id) => String(id)),
      ),
    );

    let reservationsById: Record<string, any> = {};

    if (reservationIds.length) {
      const reservations =
        await this.zendeskReservationsService.getReservationsByIds(
          reservationIds,
        );

      reservationsById = (reservations as any[]).reduce(
        (acc, reservation: any) => {
          if (
            reservation &&
            reservation.reservation_id !== null &&
            reservation.reservation_id !== undefined
          ) {
            const key = String(reservation.reservation_id);
            acc[key] = reservation;
          }
          return acc;
        },
        {} as Record<string, any>,
      );
    }

    return tickets.map((ticket: any) => {
      const ticketResId =
        ticket &&
        ticket.reservation_id !== null &&
        ticket.reservation_id !== undefined
          ? String(ticket.reservation_id)
          : null;

      const reservation =
        ticketResId && reservationsById[ticketResId]
          ? reservationsById[ticketResId]
          : null;

      const reservationMetadata = reservation
        ? {
            city: reservation.city ?? null,
            multiUnitBuilding:
              reservation.multiUnitBuilding ?? reservation.buildingName ?? null,
            internalName:
              reservation.internalName ?? reservation.property_id ?? null,
          }
        : null;

      const requester: any = ticket.requester_id || null;
      const fullName: string | null =
        (requester && typeof requester.name === 'string' && requester.name) ||
        (typeof ticket.requester_name === 'string'
          ? ticket.requester_name
          : null);

      let firstName: string | null = null;
      let lastName: string | null = null;

      if (fullName) {
        const parts = fullName.trim().split(/\s+/);
        if (parts.length > 0) {
          firstName = parts[0];
          lastName = parts.length > 1 ? parts.slice(1).join(' ') : null;
        }
      }

      const zendeskUserMetadata =
        requester || fullName
          ? {
              id: requester && requester.id !== undefined ? requester.id : null,
              name: fullName,
              firstName,
              surname: lastName,
              email:
                (requester && typeof requester.email === 'string'
                  ? requester.email
                  : typeof ticket.requester_email === 'string'
                    ? ticket.requester_email
                    : null) || null,
            }
          : null;

      return {
        ...ticket,
        reservation,
        reservationMetadata,
        zendeskUserMetadata,
      };
    });
  }

  async getTopAgentsByEfficiency(limit = 5) {
    const efficiencyResults = await this.zendeskTicketModel.aggregate<{
      _id: string;
      totalTickets: number;
      solvedTickets: number;
      efficiency: number;
    }>([
      {
        $match: {
          main_agent: { $exists: true, $ne: null },
          // filter out empty strings explicitly to avoid duplicate $ne keys
          $expr: { $ne: ['$main_agent', ''] },
        },
      },
      {
        $group: {
          _id: '$main_agent',
          totalTickets: { $sum: 1 },
          solvedTickets: {
            $sum: {
              $cond: [{ $eq: ['$issue_solved', true] }, 1, 0],
            },
          },
        },
      },
      {
        $addFields: {
          efficiency: {
            $cond: [
              { $gt: ['$totalTickets', 0] },
              { $divide: ['$solvedTickets', '$totalTickets'] },
              0,
            ],
          },
        },
      },
      // Only consider agents with at least 10 solved tickets
      {
        $match: {
          solvedTickets: { $gte: 10 },
        },
      },
      {
        $sort: { efficiency: -1, totalTickets: -1 },
      },
      {
        $limit: limit,
      },
    ]);

    const agents = efficiencyResults.map((r) => r._id);

    // If no agents, return early
    if (!agents.length) {
      return [];
    }

    // Compute fact agreement score per agent (using fact_agreement_rating 0–10)
    const factsTickets = await this.zendeskTicketModel
      .find(
        {
          main_agent: { $in: agents },
          existing_facts_agreement: { $exists: true, $ne: [] },
        },
        {
          main_agent: 1,
          existing_facts_agreement: 1,
        },
      )
      .lean();

    const factAggregates = new Map<string, { sum: number; count: number }>();

    for (const ticket of factsTickets) {
      const agentName = (ticket as any)?.main_agent;
      if (!agentName) continue;

      const facts = (ticket as any)?.existing_facts_agreement;
      if (!Array.isArray(facts) || facts.length === 0) continue;

      for (const fact of facts) {
        const raw = (fact as any)?.fact_agreement_rating;
        if (raw === undefined || raw === null) continue;
        const numeric = parseFloat(String(raw));
        if (Number.isNaN(numeric)) continue;

        const agg = factAggregates.get(agentName) ?? { sum: 0, count: 0 };
        agg.sum += numeric;
        agg.count += 1;
        factAggregates.set(agentName, agg);
      }
    }

    return efficiencyResults.map((r) => {
      const factAgg = factAggregates.get(r._id);
      let factAgreementRatio = 0;
      let factAgreementScore = 0;

      if (factAgg && factAgg.count > 0) {
        factAgreementRatio = factAgg.sum / (10 * factAgg.count);
        if (factAgreementRatio < 0) factAgreementRatio = 0;
        else if (factAgreementRatio > 1) factAgreementRatio = 1;
        factAgreementScore = factAgreementRatio * 10;
      }

      return {
        agent: r._id,
        totalTickets: r.totalTickets,
        solvedTickets: r.solvedTickets,
        efficiency: r.efficiency,
        factAgreementRatio,
        factAgreementScore,
      };
    });
  }

  /**
   * Average host sentiment score per agent (main_agent).
   * For each ticket we:
   *  - take its main_agent
   *  - read host_friendliness_scores[main_agent]
   * Then we average that score per agent across all tickets.
   */
  async getAverageHostSentimentScore() {
    const tickets = await this.zendeskTicketModel
      .find(
        {
          main_agent: { $exists: true, $ne: null },
          host_friendliness_scores: { $exists: true, $ne: null },
        },
        { main_agent: 1, host_friendliness_scores: 1 },
      )
      .lean();

    const aggregates = new Map<string, { sum: number; count: number }>();

    for (const ticket of tickets) {
      const agentName = (ticket as any)?.main_agent;
      if (!agentName) {
        continue;
      }

      const score = this.extractMainAgentSentiment(ticket);
      if (typeof score !== 'number') {
        continue;
      }

      const current = aggregates.get(agentName) ?? { sum: 0, count: 0 };
      current.sum += score;
      current.count += 1;
      aggregates.set(agentName, current);
    }

    const result: Record<string, number> = {};
    for (const [agentName, { sum, count }] of aggregates.entries()) {
      if (count > 0) {
        result[agentName] = sum / count;
      }
    }

    return result;
  }

  /**
   * For a given main_agent, get all tickets where
   * existing_facts_agreement exists and is a non-empty array.
   */
  async getAgentTicketsWithExistingFacts(agent: string) {
    const tickets = await this.zendeskTicketModel
      .find(
        {
          main_agent: agent,
          existing_facts_agreement: { $exists: true, $ne: [] },
        },
        {
          // select only key fields by default to keep payload reasonable
          id: 1,
          main_agent: 1,
          issue_solved: 1,
          host_friendliness_scores: 1,
          main_host: 1,
          existing_facts_agreement: 1,
          created_at: 1,
          updated_at: 1,
        },
      )
      .lean();

    return tickets;
  }

  /**
   * Compute a composite score for an agent:
   * 60% efficiency, 30% host sentiment, 10% fact agreement score.
   *
   * - efficiencyRatio: solved / total tickets for that agent
   * - sentimentAvg: average host sentiment (from host_friendliness_scores[main_agent]) for that agent, out of 5
   * - sentimentRatio: sentimentAvg / 5 (0–1)
   * - factAgreementRatio: averaged fact agreement ratio where, per ticket,
   *     ticketFactAgreementRatio = sum(fact_agreement_rating) / (10 * count(existing_facts_agreement))
   *
   * Final scores on a 0–100 scale:
   * - efficiencyScore = efficiencyRatio * 60
   * - sentimentScore = sentimentRatio * 30
   * - factAgreementScore = factAgreementRatio * 10
   * - compositeScore = efficiencyScore + sentimentScore + factAgreementScore
   */
  async getAgentCompositeScore(agent: string) {
    const baseQuery = { main_agent: agent };

    const [
      totalTickets,
      solvedTickets,
      agentSentimentTickets,
      agentFactsTickets,
    ] = await Promise.all([
      this.zendeskTicketModel.countDocuments(baseQuery),
      this.zendeskTicketModel.countDocuments({
        ...baseQuery,
        issue_solved: true,
      }),
      this.zendeskTicketModel
        .find(
          {
            ...baseQuery,
            host_friendliness_scores: { $exists: true, $ne: null },
          },
          {
            main_agent: 1,
            host_friendliness_scores: 1,
          },
        )
        .lean(),
      this.zendeskTicketModel
        .find(
          {
            ...baseQuery,
            existing_facts_agreement: { $exists: true, $ne: [] },
          },
          {
            existing_facts_agreement: 1,
          },
        )
        .lean(),
    ]);

    const efficiencyRatio = totalTickets > 0 ? solvedTickets / totalTickets : 0;

    // Compute sentimentScore for this agent from JSON field, using only main_agent's score
    let sentimentSum = 0;
    let sentimentCount = 0;
    for (const ticket of agentSentimentTickets) {
      const score = this.extractMainAgentSentiment(ticket);
      if (typeof score === 'number') {
        sentimentSum += score;
        sentimentCount += 1;
      }
    }
    // sentimentAvg is on the original 0–5 scale
    const sentimentAvg = sentimentCount > 0 ? sentimentSum / sentimentCount : 0;
    const sentimentRatio = sentimentAvg > 0 ? sentimentAvg / 5 : 0;

    let factRatingSum = 0;
    let factRatingCount = 0;

    for (const ticket of agentFactsTickets) {
      const facts = (ticket as any)?.existing_facts_agreement;
      if (!Array.isArray(facts) || facts.length === 0) {
        continue;
      }

      for (const fact of facts) {
        const raw = (fact as any)?.fact_agreement_rating;
        if (raw === undefined || raw === null) {
          continue;
        }
        const numeric = parseFloat(String(raw));
        if (Number.isNaN(numeric)) {
          continue;
        }
        factRatingSum += numeric;
        factRatingCount += 1;
      }
    }

    let factAgreementRatio = 0;
    if (factRatingCount > 0) {
      factAgreementRatio = factRatingSum / (10 * factRatingCount);
      if (factAgreementRatio < 0) {
        factAgreementRatio = 0;
      } else if (factAgreementRatio > 1) {
        factAgreementRatio = 1;
      }
    }

    // Convert each component to its weighted 0–100 contribution
    const efficiencyScore = efficiencyRatio * 60;
    const sentimentScore = sentimentRatio * 30;
    const factAgreementScore = factAgreementRatio * 10;

    const compositeScore =
      efficiencyScore + sentimentScore + factAgreementScore;

    const unsolvedTickets = totalTickets - solvedTickets;

    return {
      agent,
      totalTickets,
      solvedTickets,
      unsolvedTickets,
      efficiencyRatio,
      efficiencyScore,
      sentimentAvg,
      sentimentRatio,
      sentimentScore,
      factAgreementRatio,
      factAgreementScore,
      compositeScore,
    };
  }

  /**
   * Compute composite scores for all agents in a single pass for performance.
   * This avoids N+1 queries by loading all relevant tickets once and
   * aggregating in memory.
   */
  async getAllAgentsCompositeScores() {
    // Load only fields we need for scoring
    const tickets = await this.zendeskTicketModel
      .find(
        {
          main_agent: { $exists: true, $ne: null },
        },
        {
          main_agent: 1,
          issue_solved: 1,
          host_friendliness_scores: 1,
          existing_facts_agreement: 1,
        },
      )
      .lean();

    if (!tickets.length) {
      return [];
    }

    type Agg = {
      totalTickets: number;
      solvedTickets: number;
      sentimentSum: number;
      sentimentCount: number;
      factRatingSum: number;
      factRatingCount: number;
    };

    const aggregates = new Map<string, Agg>();

    for (const ticket of tickets) {
      const agentName = (ticket as any)?.main_agent;
      if (!agentName || typeof agentName !== 'string' || !agentName.trim()) {
        continue;
      }

      let agg = aggregates.get(agentName);
      if (!agg) {
        agg = {
          totalTickets: 0,
          solvedTickets: 0,
          sentimentSum: 0,
          sentimentCount: 0,
          factRatingSum: 0,
          factRatingCount: 0,
        };
        aggregates.set(agentName, agg);
      }

      // Ticket counts
      agg.totalTickets += 1;
      if ((ticket as any)?.issue_solved === true) {
        agg.solvedTickets += 1;
      }

      // Sentiment from host_friendliness_scores[main_agent]
      const sentiment = this.extractMainAgentSentiment(ticket);
      if (typeof sentiment === 'number') {
        agg.sentimentSum += sentiment;
        agg.sentimentCount += 1;
      }

      // Fact agreement ratings from existing_facts_agreement[].fact_agreement_rating
      const facts = (ticket as any)?.existing_facts_agreement;
      if (Array.isArray(facts) && facts.length > 0) {
        for (const fact of facts) {
          const raw = (fact as any)?.fact_agreement_rating;
          if (raw === undefined || raw === null) {
            continue;
          }
          const numeric = parseFloat(String(raw));
          if (Number.isNaN(numeric)) {
            continue;
          }
          agg.factRatingSum += numeric;
          agg.factRatingCount += 1;
        }
      }
    }

    // Build score objects per agent
    const scores = Array.from(aggregates.entries()).map(([agent, agg]): any => {
      const { totalTickets, solvedTickets } = agg;
      const efficiencyRatio =
        totalTickets > 0 ? solvedTickets / totalTickets : 0;

      const sentimentAvg =
        agg.sentimentCount > 0 ? agg.sentimentSum / agg.sentimentCount : 0;
      const sentimentRatio = sentimentAvg > 0 ? sentimentAvg / 5 : 0;

      let factAgreementRatio = 0;
      if (agg.factRatingCount > 0) {
        factAgreementRatio = agg.factRatingSum / (10 * agg.factRatingCount);
        if (factAgreementRatio < 0) factAgreementRatio = 0;
        else if (factAgreementRatio > 1) factAgreementRatio = 1;
      }

      const efficiencyScore = efficiencyRatio * 60;
      const sentimentScore = sentimentRatio * 30;
      const factAgreementScore = factAgreementRatio * 10;
      const compositeScore =
        efficiencyScore + sentimentScore + factAgreementScore;

      const unsolvedTickets = totalTickets - solvedTickets;

      return {
        agent,
        totalTickets,
        solvedTickets,
        unsolvedTickets,
        efficiencyRatio,
        efficiencyScore,
        sentimentAvg,
        sentimentRatio,
        sentimentScore,
        factAgreementRatio,
        factAgreementScore,
        compositeScore,
      };
    });

    // Sort by compositeScore descending for consistent ordering
    return scores.sort((a, b) => b.compositeScore - a.compositeScore);
  }

  /**
   * Get top 5 and worst 3 agents by composite score.
   */
  async getTopAndWorstAgentsByComposite() {
    const allScores = await this.getAllAgentsCompositeScores();

    if (!allScores.length) {
      return { top: [], worst: [] };
    }

    const topLimit = Math.min(5, allScores.length);
    const worstLimit = Math.min(3, allScores.length);

    const top = allScores.slice(0, topLimit);
    const worst = allScores.slice(-worstLimit).reverse();

    return { top, worst };
  }
}
