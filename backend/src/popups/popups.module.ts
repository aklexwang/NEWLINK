import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { Popup } from './popup.entity';
import { PopupSeen } from './popup-seen.entity';
import { AdminPopupsController, PopupsController } from './popups.controller';

/** 회원앱 팝업 (12/30) */
@Module({
  imports: [TypeOrmModule.forFeature([Popup, PopupSeen]), AuthModule],
  controllers: [PopupsController, AdminPopupsController],
})
export class PopupsModule {}
