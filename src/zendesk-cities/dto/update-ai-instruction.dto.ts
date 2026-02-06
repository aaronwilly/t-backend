import { PartialType } from '@nestjs/swagger';
import { CreateAiInstructionDto } from './create-ai-instruction.dto';

export class UpdateAiInstructionDto extends PartialType(
  CreateAiInstructionDto,
) {}
