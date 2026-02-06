import { Module } from '@nestjs/common';
import { CleaningAssignmentsService } from './cleaning-assignments.service';
import { CleaningAssignmentsController } from './cleaning-assignments.controller';

@Module({
  controllers: [CleaningAssignmentsController],
  providers: [CleaningAssignmentsService],
  exports: [CleaningAssignmentsService],
})
export class CleaningAssignmentsModule {}
