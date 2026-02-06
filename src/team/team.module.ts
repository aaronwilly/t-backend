import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TeamService } from './team.service';
import { TeamController } from './team.controller';
import { Team, TeamSchema } from './schemas/team.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { ApiKey, ApiKeySchema } from '../apikey/schemas/apikey.schema';
import { JwtService } from '@nestjs/jwt';

@Module({
  imports: [
    MongooseModule.forFeature(
      [
        { name: Team.name, schema: TeamSchema },
        { name: User.name, schema: UserSchema },
        { name: ApiKey.name, schema: ApiKeySchema },
      ],
      'listings',
    ),
  ],
  controllers: [TeamController],
  providers: [TeamService, JwtService],
  exports: [TeamService],
})
export class TeamModule {}
