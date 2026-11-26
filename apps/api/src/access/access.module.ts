import { Module } from '@nestjs/common';
import { AccessController } from './access.controller';
import { AccessService } from './access.service';
import { ProfileController } from './profile.controller';

@Module({
  controllers: [ProfileController, AccessController],
  providers: [AccessService],
  exports: [AccessService],
})
export class AccessModule {}
