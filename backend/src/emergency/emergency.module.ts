import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppSetting } from '../ads/app-setting.entity';
import { EmergencyAck } from './emergency-ack.entity';
import {
  AdminEmergencyController,
  EmergencyController,
} from './emergency.controller';
import { EmergencyService } from './emergency.service';

@Module({
  imports: [TypeOrmModule.forFeature([AppSetting, EmergencyAck])],
  controllers: [EmergencyController, AdminEmergencyController],
  providers: [EmergencyService],
})
export class EmergencyModule {}
