import { SavedPhotoController } from './saved-photo.controller';
import { SavedPhotosService } from './saved-photos.service';
import { SavedPostPhoto } from './saved-post-photo.entity';
import { InviteLinkCheckService } from './invite-link-check.service';
import { DeadRoomCleanupService } from './dead-room-cleanup.service';
import { DeletedRoom } from './deleted-room.entity';
import { PostSearchLog } from './post-search-log.entity';
import { PostSearchService } from './post-search.service';
import { PostSearchController } from './post-search.controller';
import { AnalyticsModule } from '../analytics/analytics.module';
import { FeedRefreshService } from './feed-refresh.service';
import { ChannelQuickPreviewService } from './channel-quick-preview.service';
import { RankAd } from '../ads/rank-ad.entity';
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CategoryAiService } from '../auto-manage/category-ai.service';
import { PostPreviewService } from './post-preview.service';
import { PostPreviewCache } from './post-preview-cache.entity';
import { CreatedOnBackfillService } from './created-on-backfill.service';
import { ProtectedPostService } from './protected-post.service';
import { FeedMediaController } from './feed-media.controller';
import { LinkImageController } from './link-image.controller';
import { LinkImageService } from './link-image.service';
import { RecommendDiscoveryService } from './recommend-discovery.service';
import { LinkPreviewService } from './link-preview.service';
import { CategoryEntity } from '../categories/category.entity';
import { ChannelImportCandidate } from '../auto-manage/channel-import-candidate.entity';
import { Channel } from '../channels/channel.entity';
import { ChannelsModule } from '../channels/channels.module';
import { ChannelEvent } from './channel-event.entity';
import { ChannelPost } from './channel-post.entity';
import { GroupMessage } from './group-message.entity';
import { ChannelScore } from './channel-score.entity';
import { ChannelSnapshot } from './channel-snapshot.entity';
import { AutoExposeService } from './auto-expose.service';
import { ChannelCategoryService } from './channel-category.service';
import { CategoryProposal } from './category-proposal.entity';
import { CategoryReclassifyService } from './category-reclassify.service';
import { CategorySuggestionService } from './category-suggestion.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { ChannelCollectorService } from './channel-collector.service';
import { InviteDiscoveryQueueService } from './invite-discovery-queue.service';
import { FeedFilterService } from './feed-filter.service';
import { AdminFeedFilterController } from './admin-feed-filter.controller';
import { AppSetting } from '../ads/app-setting.entity';
import { MtprotoCollectorService } from './mtproto-collector.service';
import { ChannelDiscoveryService } from './channel-discovery.service';
import { KeywordSearchService } from './keyword-search.service';
import { ChannelLanguageService } from './channel-language.service';
import { ChannelMetricsService } from './channel-metrics.service';
import { DiscoveryKeyword } from './discovery-keyword.entity';
import { DiscoveryKeywordService } from './discovery-keyword.service';
import { DiscoveredUsername } from './discovered-username.entity';
import { InternalCronGuard } from './internal-cron.guard';
import { InternalStatsController } from './internal-stats.controller';
import { PublicChannelStatsController } from './public-channel-stats.controller';
import { PublicStatsController } from './public-stats.controller';
import { PublicStatsService } from './public-stats.service';
import { StatsJobService } from './stats-job.service';
import { StatsRun } from './stats-run.entity';
import { MtprotoState } from './mtproto-state.entity';
import { StatsService } from './stats.service';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ChannelsModule,
    NotificationsModule,
    AnalyticsModule,
    TypeOrmModule.forFeature([
      Channel,
      DeletedRoom,
      PostSearchLog,
      ChannelSnapshot,
      ChannelPost,
      GroupMessage,
      ChannelScore,
      ChannelEvent,
      ChannelImportCandidate,
      DiscoveredUsername,
      DiscoveryKeyword,
      StatsRun,
      MtprotoState,
      CategoryProposal,
      CategoryEntity,
      RankAd,
      AppSetting,
      PostPreviewCache,
      SavedPostPhoto,
    ]),
  ],
  controllers: [
    FeedMediaController,
    SavedPhotoController,
    LinkImageController,
    PostSearchController,
    AdminFeedFilterController,
    InternalStatsController,
    PublicChannelStatsController,
    PublicStatsController,
  ],
  providers: [
    SavedPhotosService,
    LinkImageService,
    RecommendDiscoveryService,
    PostPreviewService,
    ProtectedPostService,
    CreatedOnBackfillService,
    LinkPreviewService,
    ChannelQuickPreviewService,
    StatsService,
    ChannelCollectorService,
    InviteDiscoveryQueueService,
    FeedFilterService,
    MtprotoCollectorService,
    ChannelDiscoveryService,
    DiscoveryKeywordService,
    KeywordSearchService,
    ChannelLanguageService,
    CategoryAiService,
    ChannelCategoryService,
    CategoryReclassifyService,
    CategorySuggestionService,
    AutoExposeService,
    ChannelMetricsService,
    StatsJobService,
    InternalCronGuard,
    PublicStatsService,
    FeedRefreshService,
    InviteLinkCheckService,
    DeadRoomCleanupService,
    PostSearchService,
  ],
  exports: [
    DeadRoomCleanupService,
    PostSearchService,
    ChannelQuickPreviewService,
    MtprotoCollectorService,
    StatsService,
    ChannelCollectorService,
    ChannelMetricsService,
    StatsJobService,
    PublicStatsService,
    AutoExposeService,
    ChannelCategoryService,
    CategoryReclassifyService,
    CategorySuggestionService,
    ChannelLanguageService,
    CategoryAiService,
    ChannelDiscoveryService,
  ],
})
export class StatsModule {}
