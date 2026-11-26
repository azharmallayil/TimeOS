import { Module } from '@nestjs/common';
import { AttendanceFeedController } from './attendance-feed.controller';
import { DevicesController } from './devices.controller';
import { DevicesService } from './devices.service';

@Module({
  controllers: [DevicesController, AttendanceFeedController],
  providers: [DevicesService],
  exports: [DevicesService],
})
export class DevicesModule {}
