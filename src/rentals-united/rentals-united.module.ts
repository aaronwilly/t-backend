import { Module, forwardRef } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MongooseModule } from '@nestjs/mongoose';
import { RentalsUnitedAlreadyPaidService } from './rentals-united-already-paid.service';
import { ApiKey, ApiKeySchema } from 'src/apikey/schemas/apikey.schema';
import { Team, TeamSchema } from 'src/team/schemas/team.schema';
import { User, UserSchema } from 'src/users/schemas/user.schema';
import { PmsModule } from 'src/pms/pms.module';

@Module({
  imports: [
    HttpModule,
    TypeOrmModule,
    MongooseModule.forFeature(
      [
        { name: ApiKey.name, schema: ApiKeySchema },
        { name: Team.name, schema: TeamSchema },
        { name: User.name, schema: UserSchema },
      ],
      'listings',
    ),
    forwardRef(() => PmsModule), // This provides GuestyService
  ],
  providers: [RentalsUnitedAlreadyPaidService],
  exports: [RentalsUnitedAlreadyPaidService],
})
export class RentalsUnitedModule {}
