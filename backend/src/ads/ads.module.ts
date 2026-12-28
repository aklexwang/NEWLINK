import { AnalyticsModule } from '../analytics/analytics.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/channel.entity';
import { TelegramAdminNotifyService } from '../common/telegram-admin-notify.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { User } from '../users/user.entity';
import { AdDailyStat } from './ad-daily-stat.entity';
import { AdExpiryService } from './ad-expiry.service';
import { BannerImageService } from './banner-image.service';
import { BannerVideoService } from './banner-video.service';
import { AdStatsService } from './ad-stats.service';
import { AdBanner } from './ad-banner.entity';
import { RankAd } from './rank-ad.entity';
import { RankAdsService } from './rank-ads.service';
import { TextAd } from './text-ad.entity';
import { FeedAd } from './feed-ad.entity';
import { FeedAdsService } from './feed-ads.service';
import { AdInquiry } from './ad-inquiry.entity';
import { AdInquiriesService } from './ad-inquiries.service';
import { TextAdsService } from './text-ads.service';
import {
  AdminAdBannersController,
  AdminAdStatsController,
  AdminRankAdsController,
  AdminTextAdsController,
  AdminFeedAdsController,
  AdInquiriesController,
  AdminAdInquiriesController,
  PublicAdsController,
} from './ads.controller';
import { AdsService } from './ads.service';
import { AppSetting } from './app-setting.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AdBanner,
      TextAd,
      FeedAd,
      AdInquiry,
      AppSetting,
      RankAd,
      Channel,
      AdDailyStat,
      User,
    ]),
    NotificationsModule,
    AnalyticsModule,
  ],
  controllers: [
    PublicAdsController,
    AdminAdBannersController,
    AdminRankAdsController,
    AdminAdStatsController,
    AdminTextAdsController,
    AdminFeedAdsController,
    AdInquiriesController,
    AdminAdInquiriesController,
  ],
  providers: [
    BannerImageService,
    BannerVideoService,
    AdsService,
    RankAdsService,
    TextAdsService,
    FeedAdsService,
    AdInquiriesService,
    AdExpiryService,
    AdStatsService,
    TelegramAdminNotifyService,
  ],
  exports: [AdsService, AdStatsService],
})
export class AdsModule {}
