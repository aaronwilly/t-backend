import { PartialType } from '@nestjs/swagger';
import { CreateGuestClaimDto } from './create-guest-claim.dto';

export class UpdateGuestClaimDto extends PartialType(CreateGuestClaimDto) {}
