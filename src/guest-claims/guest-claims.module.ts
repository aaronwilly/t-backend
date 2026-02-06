import { Module } from '@nestjs/common';
import { GuestClaimsController } from './guest-claims.controller';
import { GuestClaimsService } from './guest-claims.service';

@Module({
  controllers: [GuestClaimsController],
  providers: [GuestClaimsService],
  exports: [GuestClaimsService],
})
export class GuestClaimsModule {}
