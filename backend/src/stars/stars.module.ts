import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppSetting } from '../ads/app-setting.entity';
import { AuthModule } from '../auth/auth.module';
import { User } from '../users/user.entity';
import { UsersModule } from '../users/users.module';
import {
  StarAccount,
  StarBet,
  StarGiftRequest,
  StarLedger,
  StarPrediction,
} from './star.entity';
import { AdminStarsController, StarsController } from './stars.controller';
import { StarsService } from './stars.service';

/** 별 (12/28) — umbra 시험 주소 전용. 기존 보상(TON)과 완전히 분리 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      StarAccount,
      StarLedger,
      StarPrediction,
      StarBet,
      StarGiftRequest,
      AppSetting,
      User,
    ]),
    AuthModule,
    UsersModule,
  ],
  controllers: [StarsController, AdminStarsController],
  providers: [StarsService],
  exports: [StarsService],
})
export class StarsModule {}
