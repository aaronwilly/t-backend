import { Module } from '@nestjs/common';
import { FriendsFamilyController } from './friends-family.controller';
import { FriendsFamilyService } from './friends-family.service';

@Module({
  controllers: [FriendsFamilyController],
  providers: [FriendsFamilyService],
  exports: [FriendsFamilyService],
})
export class FriendsFamilyModule {}
