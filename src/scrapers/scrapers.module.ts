import { Module } from '@nestjs/common';
import { AirbnbModule } from './airbnb/airbnb.module';

@Module({
  imports: [AirbnbModule],
  exports: [AirbnbModule],
})
export class ScrapersModule {}
