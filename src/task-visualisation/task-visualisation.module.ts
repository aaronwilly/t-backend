import { forwardRef, Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { AuthModule } from 'src/auth/auth.module';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import { PassportModule } from '@nestjs/passport';
import { UsersModule } from 'src/users/users.module';
import { RentalsUnitedModule } from 'src/rentals-united/rentals-united.module';
import { TaskVisualizationService } from './task-visualization.service';
import { TaskVisualizationController } from './task-visualization.controller';

@Module({
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    forwardRef(() => AuthModule),
    forwardRef(() => UsersModule),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    RentalsUnitedModule,
  ],
  controllers: [TaskVisualizationController],
  providers: [TaskVisualizationService, JwtSimplifiedGuard],
})
export class TaskVisualizationModule {}
