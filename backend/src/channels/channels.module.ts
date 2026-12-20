import { RewardSettings } from '../payments/reward-settings.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AnalyticsModule } from '../analytics/analytics.module';
import { UsersModule } from '../users/users.module';
import { ChannelRecommendation } from './channel-recommendation.entity';
import { ChannelFavorite } from './channel-favorite.entity';
import { Channel } from './channel.entity';
import { ChannelsController } from './channels.controller';
import { ChannelsService } from './channels.service';
import { TelegramAdminNotifyService } from '../common/telegram-admin-notify.service';
import { TelegramAvatarController } from './telegram-avatar.controller';
import { TelegramAvatarService } from './telegram-avatar.service';
import { AvatarCache } from './avatar-cache.entity';
import { TelegramPreviewService } from './telegram-preview.service';
import { ChannelVerifyService } from './channel-verify.service';
import { ChannelShareService } from './channel-share.service';
import { ChannelEvent } from '../stats/channel-event.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Channel,
      ChannelRecommendation,
      ChannelFavorite,
      ChannelEvent,
      RewardSettings,
      AvatarCache,
    ]),
    UsersModule,
    AnalyticsModule,
  ],
  controllers: [ChannelsController, TelegramAvatarController],
  providers: [
    ChannelShareService,
    ChannelsService,
    TelegramPreviewService,
    TelegramAvatarService,
    TelegramAdminNotifyService,
    ChannelVerifyService,
  ],
  exports: [
    ChannelsService,
    TelegramPreviewService,
    TelegramAvatarService,
    ChannelVerifyService,
    TelegramAdminNotifyService,
  ],
})
export class ChannelsModule {}
