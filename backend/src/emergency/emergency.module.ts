import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppSetting } from '../ads/app-setting.entity';
import { EmergencyAck } from './emergency-ack.entity';
import {
  AdminEmergencyController,
  AdminNoticeChannelController,
  EmergencyController,
} from './emergency.controller';
import { ChannelPostService } from './channel-post.service';
import { EmergencyService } from './emergency.service';

@Module({
  imports: [TypeOrmModule.forFeature([AppSetting, EmergencyAck])],
  controllers: [
    EmergencyController,
    AdminEmergencyController,
    AdminNoticeChannelController,
  ],
  providers: [EmergencyService, ChannelPostService],
})
export class EmergencyModule {}
