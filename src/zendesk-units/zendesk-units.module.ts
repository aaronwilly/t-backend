import { Module } from '@nestjs/common';
import { ZendeskUnitsService } from './zendesk-units.service';
import { ZendeskUnitsController } from './zendesk-units.controller';
import { JwtService } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from 'src/users/schemas/user.schema';
import { ZendeskBuildingPortalModule } from 'src/zendesk-building-portal/zendesk-building-portal.module';

@Module({
  imports: [
    MongooseModule.forFeature(
      [{ name: User.name, schema: UserSchema }],
      'listings',
    ),
    ZendeskBuildingPortalModule,
  ],
  controllers: [ZendeskUnitsController],
  providers: [ZendeskUnitsService, JwtService],
})
export class ZendeskUnitsModule {}
