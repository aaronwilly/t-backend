import { Module } from '@nestjs/common';
import { User, UserSchema } from 'src/users/schemas/user.schema';
import { MongooseModule } from '@nestjs/mongoose';
import { PropertyHierarchyController } from './property-hierarchy.controller';
import { PropertyHierarchyService } from './property-hierarchy.service';
import { AuditLogService } from 'src/audit-logs/audit-log.service';

@Module({
  imports: [
    MongooseModule.forFeature(
      [{ name: User.name, schema: UserSchema }],
      'listings',
    ),
  ],
  controllers: [PropertyHierarchyController],
  providers: [PropertyHierarchyService, AuditLogService],
  exports: [PropertyHierarchyService],
})
export class PropertyHierarchyModule {}
