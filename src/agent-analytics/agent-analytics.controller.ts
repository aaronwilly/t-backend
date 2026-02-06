import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AgentAnalyticsService } from './agent-analytics.service';
import { AgentAnalyticsAgentDto } from './dto/agent-analytics-agent.dto';

@ApiTags('Agent Analytics')
@Controller('agent-analytics')
export class AgentAnalyticsController {
  constructor(private readonly agentAnalyticsService: AgentAnalyticsService) {}

  @Get('main-agents')
  @ApiOperation({
    summary: 'Get list of all unique main_agent values',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Array of unique main_agent strings',
    type: [String],
  })
  async getUniqueMainAgents() {
    return this.agentAnalyticsService.getUniqueMainAgents();
  }

  @Get('efficiency')
  @ApiOperation({
    summary:
      'Get efficiency for a given main_agent (issue_solved true / total tickets)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Efficiency metrics for the specified agent',
  })
  async getAgentEfficiency(@Query() query: AgentAnalyticsAgentDto) {
    return this.agentAnalyticsService.getAgentEfficiency(query.agent);
  }

  @Get('tickets/summary')
  @ApiOperation({
    summary: 'Get global totals of solved and unsolved tickets',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Returns { totalTickets, solvedTickets, unsolvedTickets } across all Zendesk tickets',
  })
  async getGlobalSolvedAndUnsolvedTickets() {
    return this.agentAnalyticsService.getGlobalSolvedAndUnsolvedTickets();
  }

  @Get('tickets/open')
  @ApiOperation({
    summary: 'Get summary of current open tickets (status in [2, 3, 4, 5])',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Returns { totalOpenTickets, byStatus: { "2": n2, "3": n3, "4": n4, "5": n5 } }',
  })
  async getCurrentOpenTicketsSummary() {
    return this.agentAnalyticsService.getCurrentOpenTicketsSummary();
  }

  @Get('tickets/facts-need-answer')
  @ApiOperation({
    summary:
      'Get tickets where facts_need_answer and new_facts exist and are non-empty',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Returns tickets with id, facts_need_answer, and new_facts fields populated',
  })
  async getTicketsWithFactsNeedingAnswers() {
    return this.agentAnalyticsService.getTicketsWithFactsNeedingAnswers();
  }

  @Get('host-sentiment/average')
  @ApiOperation({
    summary:
      'Get average host_sentiment_score across all tickets in the collection',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Average host_sentiment_score and ticket count',
  })
  async getAverageHostSentimentScore() {
    return this.agentAnalyticsService.getAverageHostSentimentScore();
  }

  @Get('facts')
  @ApiOperation({
    summary:
      'Get tickets for a given main_agent where existing_facts_agreement is non-empty',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Tickets for the agent with existing_facts_agreement present and non-empty',
  })
  async getAgentTicketsWithExistingFacts(
    @Query() query: AgentAnalyticsAgentDto,
  ) {
    return this.agentAnalyticsService.getAgentTicketsWithExistingFacts(
      query.agent,
    );
  }

  @Get('score')
  @ApiOperation({
    summary:
      'Get composite score for an agent (60% efficiency, 30% sentiment, 10% fact agreement)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Composite score and underlying metrics for the specified agent',
  })
  async getAgentCompositeScore(@Query() query: AgentAnalyticsAgentDto) {
    return this.agentAnalyticsService.getAgentCompositeScore(query.agent);
  }

  @Get('all-agents-scores')
  @ApiOperation({
    summary:
      'Get composite scores for all agents (60% efficiency, 30% sentiment, 10% fact agreement)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Composite scores and underlying metrics for all agents, sorted by compositeScore desc',
  })
  async getAllAgentsCompositeScores() {
    return this.agentAnalyticsService.getAllAgentsCompositeScores();
  }

  @Get('top-and-worst-agents')
  @ApiOperation({
    summary:
      'Get top 5 and worst 3 agents by composite score (60% efficiency, 30% sentiment, 10% fact agreement)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Returns { top: AgentScore[], worst: AgentScore[] } ordered by compositeScore',
  })
  async getTopAndWorstAgentsByComposite() {
    return this.agentAnalyticsService.getTopAndWorstAgentsByComposite();
  }
}
