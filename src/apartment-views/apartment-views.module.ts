import { Module } from '@nestjs/common';
import { ApartmentViewsController } from './apartment-views.controller';
import { ApartmentViewsService } from './apartment-views.service';

@Module({
  imports: [],
  controllers: [ApartmentViewsController],
  providers: [ApartmentViewsService],
  exports: [ApartmentViewsService],
})
export class ApartmentViewsModule {}
