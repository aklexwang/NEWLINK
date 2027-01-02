/**
 * 모든 마이그레이션 목록 — 여기 한 곳만 고치면 된다(운영 Postgres·sqlite 공통).
 * 엔티티에 컬럼/테이블을 추가하면 반드시 마이그레이션을 만들고 여기에 추가할 것.
 * (운영은 synchronize 꺼짐 → 마이그레이션 없으면 배포 후 "column does not exist" 로 서버가 죽는다)
 * scripts/check-entity-migrations.js 가 빌드 때 이걸 검사한다.
 */
import { AddChannelStats1760852400000 } from './1760852400000-AddChannelStats';
import { AddChannelVerified1760860800000 } from './1760860800000-AddChannelVerified';
import { AddChannelDiscovery1761019200000 } from './1761019200000-AddChannelDiscovery';
import { AddCollectError1761033600000 } from './1761033600000-AddCollectError';
import { AddCollectClassifyCache1761040800000 } from './1761040800000-AddCollectClassifyCache';
import { AddChannelLanguage1761120000000 } from './1761120000000-AddChannelLanguage';
import { AddChannelVisibility1761210000000 } from './1761210000000-AddChannelVisibility';
import { AddMtprotoCollectColumns1761220000000 } from './1761220000000-AddMtprotoCollectColumns';
import { AddSnapshotActivity1761230000000 } from './1761230000000-AddSnapshotActivity';
import { AddLanguageHangulRatio1761240000000 } from './1761240000000-AddLanguageHangulRatio';
import { AddStatsRuns1761260000000 } from './1761260000000-AddStatsRuns';
import { AddUuidPkDefaults1761270000000 } from './1761270000000-AddUuidPkDefaults';
import { AddStatsRunMode1761280000000 } from './1761280000000-AddStatsRunMode';
import { AddAccessHashAndMtprotoState1761290000000 } from './1761290000000-AddAccessHashAndMtprotoState';
import { AddChannelCollectTier1761300000000 } from './1761300000000-AddChannelCollectTier';
import { AddAdminInspectJobs1761320000000 } from './1761320000000-AddAdminInspectJobs';
import { AddDiscoveryKeywords1761330000000 } from './1761330000000-AddDiscoveryKeywords';
import { AddRewardPayoutLedger1761340000000 } from './1761340000000-AddRewardPayoutLedger';
import { AddIllegalCleared1761350000000 } from './1761350000000-AddIllegalCleared';
import { AddSearchTerms1761360000000 } from './1761360000000-AddSearchTerms';
import { AddSearchLogs1761370000000 } from './1761370000000-AddSearchLogs';
import { AddTelegramOpens1761380000000 } from './1761380000000-AddTelegramOpens';
import { AddTitleLocked1761390000000 } from './1761390000000-AddTitleLocked';
import { AddChannelNextCollectAt1761400000000 } from './1761400000000-AddChannelNextCollectAt';
import { AddLinkedChat1761410000000 } from './1761410000000-AddLinkedChat';
import { AddMemberDeltas1761420000000 } from './1761420000000-AddMemberDeltas';
import { AddCategoryProposals1761430000000 } from './1761430000000-AddCategoryProposals';
import { AddCategorySuggestionsAndNotifications1761440000000 } from './1761440000000-AddCategorySuggestionsAndNotifications';
import { AddRewardToggleLog1761450000000 } from './1761450000000-AddRewardToggleLog';
import { AddAdBanners1761460000000 } from './1761460000000-AddAdBanners';
import { AddRankAds1761470000000 } from './1761470000000-AddRankAds';
import { AddAdPayments1761480000000 } from './1761480000000-AddAdPayments';
import { AddUserAdvertiser1761490000000 } from './1761490000000-AddUserAdvertiser';
import { AddAdAdvertiserAndStats1761500000000 } from './1761500000000-AddAdAdvertiserAndStats';
import { AddStoredImages1761510000000 } from './1761510000000-AddStoredImages';
import { AddChannelPostsPostedAtIndex1761520000000 } from './1761520000000-AddChannelPostsPostedAtIndex';
import { AddMemberActivities1761530000000 } from './1761530000000-AddMemberActivities';
import { AddVisitors1761540000000 } from './1761540000000-AddVisitors';
import { AddChannelJoinRequestedAt1761600000000 } from './1761600000000-AddChannelJoinRequestedAt';
import { AddChannelJoinRequestAccount1761700000000 } from './1761700000000-AddChannelJoinRequestAccount';
import { AddChannelTelegramAccessAccount1761800000000 } from './1761800000000-AddChannelTelegramAccessAccount';

import { AddGroupMessages1761900000000 } from './1761900000000-AddGroupMessages';
import { AddChannelInviteRequestNeeded1762000000000 } from './1762000000000-AddChannelInviteRequestNeeded';
import { AddPromo1762100000000 } from './1762100000000-AddPromo';
import { AddBannerPlacement1762200000000 } from './1762200000000-AddBannerPlacement';
import { AddChannelFeedPicked1762300000000 } from './1762300000000-AddChannelFeedPicked';
import { AddNotices1762400000000 } from './1762400000000-AddNotices';
import { AddPromoJoinAttempts1762500000000 } from './1762500000000-AddPromoJoinAttempts';
import { AddVisitorDaily1762600000000 } from './1762600000000-AddVisitorDaily';
import { AddVisitorIps1762700000000 } from './1762700000000-AddVisitorIps';
import { AddVisitorVisitCount1762800000000 } from './1762800000000-AddVisitorVisitCount';
import { AddAdminAccounts1762900000000 } from './1762900000000-AddAdminAccounts';
import { AddAdminAccountOtp1763000000000 } from './1763000000000-AddAdminAccountOtp';
import { ClearCloudflareVisitorIps1763100000000 } from './1763100000000-ClearCloudflareVisitorIps';
import { AddChannelPostsChannelPostedIndex1763200000000 } from './1763200000000-AddChannelPostsChannelPostedIndex';
import { AddChannelInviteDead1763300000000 } from './1763300000000-AddChannelInviteDead';
import { AddVisitorDays1763400000000 } from './1763400000000-AddVisitorDays';
import { AddDeletedRooms1763500000000 } from './1763500000000-AddDeletedRooms';
import { AddPostSearch1763600000000 } from './1763600000000-AddPostSearch';
import { AddUserFeedPrefs1763700000000 } from './1763700000000-AddUserFeedPrefs';
import { AddPromoAccount1763800000000 } from './1763800000000-AddPromoAccount';
import { AddBannerSeconds1763900000000 } from './1763900000000-AddBannerSeconds';
import { AddTextAds1764000000000 } from './1764000000000-AddTextAds';
import { AddNoticeMedia1764100000000 } from './1764100000000-AddNoticeMedia';
import { AddPostPreviewCache1764200000000 } from './1764200000000-AddPostPreviewCache';
import { AddAdInquiries1764300000000 } from './1764300000000-AddAdInquiries';
import { AddAdInquiryMemo1764400000000 } from './1764400000000-AddAdInquiryMemo';
import { AddFeedBumpMinutes1764500000000 } from './1764500000000-AddFeedBumpMinutes';
import { AddSearchLogTelegramId1764600000000 } from './1764600000000-AddSearchLogTelegramId';
import { AddFeedAds1764700000000 } from './1764700000000-AddFeedAds';
import { AddChannelImpersonation1764800000000 } from './1764800000000-AddChannelImpersonation';
import { AdLinkOptional1764900000000 } from './1764900000000-AdLinkOptional';
import { AddVisitorBlocked1765000000000 } from './1765000000000-AddVisitorBlocked';
import { AddSavedPostPhotos1765100000000 } from './1765100000000-AddSavedPostPhotos';
import { AddEmergencyNoticeAcks1765200000000 } from './1765200000000-AddEmergencyNoticeAcks';
import { AddUserNoticeChannelJoined1765300000000 } from './1765300000000-AddUserNoticeChannelJoined';
import { FastCollectPinnedCategory1765400000000 } from './1765400000000-FastCollectPinnedCategory';
import { AddBannerKeywords1765500000000 } from './1765500000000-AddBannerKeywords';
import { AddGroupMessagesPostedAtIndex1765600000000 } from './1765600000000-AddGroupMessagesPostedAtIndex';
import { AddAvatarCache1765700000000 } from './1765700000000-AddAvatarCache';
import { AddStars1765800000000 } from './1765800000000-AddStars';
import { AddStarPredictionOptions1765900000000 } from './1765900000000-AddStarPredictionOptions';
import { AddStarChannelGiven1766000000000 } from './1766000000000-AddStarChannelGiven';
import { AddStarDrafts1766100000000 } from './1766100000000-AddStarDrafts';
import { AddStarDraftKorean1766200000000 } from './1766200000000-AddStarDraftKorean';
import { AddPopups1766300000000 } from './1766300000000-AddPopups';
import { AddBannerPoster1766400000000 } from './1766400000000-AddBannerPoster';
import { AddTextAdColor1766500000000 } from './1766500000000-AddTextAdColor';
import { AddPredictionHouse1766600000000 } from './1766600000000-AddPredictionHouse';
import { AddPopupSeen1766700000000 } from './1766700000000-AddPopupSeen';
export const ALL_MIGRATIONS = [
  AddChannelStats1760852400000,
  AddChannelVerified1760860800000,
  AddChannelDiscovery1761019200000,
  AddCollectError1761033600000,
  AddCollectClassifyCache1761040800000,
  AddChannelLanguage1761120000000,
  AddChannelVisibility1761210000000,
  AddMtprotoCollectColumns1761220000000,
  AddSnapshotActivity1761230000000,
  AddLanguageHangulRatio1761240000000,
  AddStatsRuns1761260000000,
  AddUuidPkDefaults1761270000000,
  AddStatsRunMode1761280000000,
  AddAccessHashAndMtprotoState1761290000000,
  AddChannelCollectTier1761300000000,
  AddAdminInspectJobs1761320000000,
  AddDiscoveryKeywords1761330000000,
  AddRewardPayoutLedger1761340000000,
  AddIllegalCleared1761350000000,
  AddSearchTerms1761360000000,
  AddSearchLogs1761370000000,
  AddTelegramOpens1761380000000,
  AddTitleLocked1761390000000,
  AddChannelNextCollectAt1761400000000,
  AddLinkedChat1761410000000,
  AddMemberDeltas1761420000000,
  AddCategoryProposals1761430000000,
  AddCategorySuggestionsAndNotifications1761440000000,
  AddRewardToggleLog1761450000000,
  AddAdBanners1761460000000,
  AddRankAds1761470000000,
  AddAdPayments1761480000000,
  AddUserAdvertiser1761490000000,
  AddAdAdvertiserAndStats1761500000000,
  AddStoredImages1761510000000,
  AddChannelPostsPostedAtIndex1761520000000,
  AddMemberActivities1761530000000,
  AddVisitors1761540000000,
  AddChannelJoinRequestedAt1761600000000,
  AddChannelJoinRequestAccount1761700000000,
  AddChannelTelegramAccessAccount1761800000000,
  AddGroupMessages1761900000000,
  AddChannelInviteRequestNeeded1762000000000,
  AddPromo1762100000000,
  AddBannerPlacement1762200000000,
  AddChannelFeedPicked1762300000000,
  AddNotices1762400000000,
  AddPromoJoinAttempts1762500000000,
  AddVisitorDaily1762600000000,
  AddVisitorIps1762700000000,
  AddVisitorVisitCount1762800000000,
  AddAdminAccounts1762900000000,
  AddAdminAccountOtp1763000000000,
  ClearCloudflareVisitorIps1763100000000,
  AddChannelPostsChannelPostedIndex1763200000000,
  AddChannelInviteDead1763300000000,
  AddVisitorDays1763400000000,
  AddDeletedRooms1763500000000,
  AddPostSearch1763600000000,
  AddUserFeedPrefs1763700000000,
  AddPromoAccount1763800000000,
  AddBannerSeconds1763900000000,
  AddTextAds1764000000000,
  AddNoticeMedia1764100000000,
  AddPostPreviewCache1764200000000,
  AddAdInquiries1764300000000,
  AddAdInquiryMemo1764400000000,
  AddFeedBumpMinutes1764500000000,
  AddSearchLogTelegramId1764600000000,
  AddFeedAds1764700000000,
  AddChannelImpersonation1764800000000,
  AdLinkOptional1764900000000,
  AddVisitorBlocked1765000000000,
  AddSavedPostPhotos1765100000000,
  AddEmergencyNoticeAcks1765200000000,
  AddUserNoticeChannelJoined1765300000000,
  FastCollectPinnedCategory1765400000000,
  AddBannerKeywords1765500000000,
  AddGroupMessagesPostedAtIndex1765600000000,
  AddAvatarCache1765700000000,
  AddStars1765800000000,
  AddStarPredictionOptions1765900000000,
  AddStarChannelGiven1766000000000,
  AddStarDrafts1766100000000,
  AddStarDraftKorean1766200000000,
  AddPopups1766300000000,
  AddBannerPoster1766400000000,
  AddTextAdColor1766500000000,
  AddPredictionHouse1766600000000,
  AddPopupSeen1766700000000,
];
