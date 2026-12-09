import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RequestActorService } from '../analytics/request-actor.service';
import { StatsModule } from '../stats/stats.module';
import { Channel } from '../channels/channel.entity';
import { MemberActivity } from './member-activity.entity';
import { MemberActivityService } from './member-activity.service';
import { Visitor } from './visitor.entity';
import { VisitorDaily } from './visitor-daily.entity';
import { VisitorIp } from './visitor-ip.entity';
import { GeoIpService } from './geoip.service';
import { VisitorService } from './visitor.service';
import { User } from '../users/user.entity';
import { AppSetting } from '../ads/app-setting.entity';
import { VisitorDay } from './visitor-day.entity';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      MemberActivity,
      Channel,
      Visitor,
      User,
      VisitorDaily,
      VisitorIp,
      AppSetting,
      VisitorDay,
    ]),
    StatsModule,
  ],
  providers: [
    MemberActivityService,
    RequestActorService,
    VisitorService,
    GeoIpService,
  ],
  exports: [MemberActivityService, VisitorService, GeoIpService],
})
export class MemberActivityModule {}
