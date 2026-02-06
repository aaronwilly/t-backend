import { Module } from '@nestjs/common';
import { ZendeskBuildingPortalService } from './zendesk-building-portal.service';
import { ZendeskBuildingPortalController } from './zendesk-building-portal.controller';
import { User, UserSchema } from 'src/users/schemas/user.schema';
import { MongooseModule } from '@nestjs/mongoose';

@Module({
  imports: [
    MongooseModule.forFeature(
      [{ name: User.name, schema: UserSchema }],
      'listings',
    ),
  ],
  controllers: [ZendeskBuildingPortalController],
  providers: [ZendeskBuildingPortalService],
  exports: [ZendeskBuildingPortalService],
})
export class ZendeskBuildingPortalModule {}
