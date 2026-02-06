import { forwardRef, Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from 'src/auth/auth.module';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import { PassportModule } from '@nestjs/passport';
import { Alert, AlertSchema } from './schemas/alert.schema';
import { AlertLog, AlertLogSchema } from './schemas/alert-log.schema';
import { UsersModule } from 'src/users/users.module';
import { AlertsController } from './alerts.controller';
import { AlertsService } from './alerts.service';

@Module({
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    MongooseModule.forFeature(
      [
        { name: Alert.name, schema: AlertSchema },
        { name: AlertLog.name, schema: AlertLogSchema },
      ],
      'listings',
    ),
    forwardRef(() => AuthModule),
    forwardRef(() => UsersModule),
    PassportModule.register({ defaultStrategy: 'jwt' }),
  ],
  controllers: [AlertsController],
  providers: [AlertsService, JwtSimplifiedGuard],
  exports: [AlertsService],
})
export class AlertsModule {}
