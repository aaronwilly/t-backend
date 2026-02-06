import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class AgentAnalyticsAgentDto {
  @ApiProperty({
    description: 'Agent identifier stored in main_agent field',
    example: 'agent_123',
  })
  @IsString()
  @IsNotEmpty()
  agent: string;
}
