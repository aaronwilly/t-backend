import { forwardRef, Module } from '@nestjs/common';
import { CustomHyatusService } from './custom-hyatus.service';
import { CustomHyatusController } from './custom-hyatus.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { HttpModule } from '@nestjs/axios';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import { MarketModule } from 'src/market/market.module';
import { Log, LogSchema } from 'src/pms/schemas/logs.schema';
import { CronTasksModule } from 'src/cron-tasks/cron-tasks.module';

@Module({
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    MongooseModule.forFeature(
      [
        { name: Listing.name, schema: ListingSchema },
        { name: Log.name, schema: LogSchema },
      ],
      'listings',
    ),
    forwardRef(() => MarketModule),
    forwardRef(() => CronTasksModule),
  ],
  controllers: [CustomHyatusController],
  providers: [CustomHyatusService],
  exports: [CustomHyatusService],
})
export class CustomHyatusModule {}
