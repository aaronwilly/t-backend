import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import { RentalsUnitedAlreadyPaidService } from 'src/rentals-united/rentals-united-already-paid.service';
import { BanlistService } from './banlist.service';

@Controller('banlist')
@UseGuards(JwtSimplifiedGuard)
export class BanlistController {
  constructor(
    private readonly svc: BanlistService,
    private readonly ruAlreadyPaidService: RentalsUnitedAlreadyPaidService,
  ) {}

  @Post()
  async getBanlist(@Body() query: any = {}) {
    return this.svc.getStripeAssociationsByEmail(
      query.email,
      query?.user_id,
      query.ban,
      query.unban,
    );
  }
}
