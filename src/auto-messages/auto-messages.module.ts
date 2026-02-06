import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AutoMessagesService } from './auto-messages.service';
import { AutoMessagesController } from './auto-messages.controller';
import { AutoMessageBackup } from './entities/auto-message-backup.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AutoMessageBackup])],
  controllers: [AutoMessagesController],
  providers: [AutoMessagesService],
  exports: [AutoMessagesService],
})
export class AutoMessagesModule {}
