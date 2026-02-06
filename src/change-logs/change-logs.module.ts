import { Module, Global } from '@nestjs/common';
import { ChangeLogsService } from './change-logs.service';
import { ChangeLogsController } from './change-logs.controller';

@Global() // Make this module global so it can be used everywhere without importing
@Module({
  providers: [ChangeLogsService],
  controllers: [ChangeLogsController],
  exports: [ChangeLogsService], // Export so other modules can use it
})
export class ChangeLogsModule {}
