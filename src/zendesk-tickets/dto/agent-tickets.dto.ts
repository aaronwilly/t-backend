import { ApiProperty } from '@nestjs/swagger';

export class AgentTicketsResponseDto {
  @ApiProperty({
    description: 'Agent name',
    example: 'John Doe',
  })
  agent_name: string;

  @ApiProperty({
    description: 'Number of tickets with issue_solved = False',
    example: 5,
  })
  unsolved_tickets_count: number;
}
