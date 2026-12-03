import {
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { InternalCronGuard } from './internal-cron.guard';
import { MtprotoCollectorService } from './mtproto-collector.service';
import { parseStatsCollectMode } from './stats-collect.logic';
import { StatsJobService } from './stats-job.service';

@Controller('internal/stats')
@UseGuards(InternalCronGuard)
export class InternalStatsController {
  constructor(
    private readonly statsJobService: StatsJobService,
    private readonly mtproto: MtprotoCollectorService,
  ) {}

  @Get('status')
  status() {
    return this.statsJobService.getStatus();
  }

  @Post('run')
  async runAll(
    @Query('mode') modeRaw: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    let mode = parseStatsCollectMode(modeRaw);
    // 늦게 도착한 외부 일정이 낮·자정에 full 을 돌려 하루 수집 한도를 먼저 써 버리지 않게:
    // full 은 한국 시간 02~06시에만 받고, 그 밖이면 light 로 낮춘다
    const kstHour = (new Date().getUTCHours() + 9) % 24;
    if (mode === 'full' && (kstHour < 2 || kstHour >= 6)) mode = 'light';
    // GitHub 일정은 예비: 서버 일정이 최근에 같은 모드를 이미 시작했으면 건너뛴다
    const result = await this.statsJobService.startPipeline(mode, {
      skipIfRecent: true,
    });
    if (result.skipped) {
      throw new HttpException(
        {
          accepted: false,
          skipped: true,
          started: false,
          reason: result.reason ?? 'busy',
          runId: result.runId,
          mode: result.mode,
        },
        HttpStatus.CONFLICT,
      );
    }
    res.status(HttpStatus.ACCEPTED);
    return {
      accepted: true,
      started: result.started,
      runId: result.runId,
      mode: result.mode,
    };
  }

  /** 분류대기 AI 재분류 시작(백그라운드). 상태는 GET reclassify 로 본다 */
  @Post('reclassify')
  @HttpCode(202)
  reclassify() {
    return this.statsJobService.startWeeklyCategory();
  }

  @Get('reclassify')
  reclassifyStatus() {
    return this.statsJobService.getWeeklyCategoryStatus();
  }

  @Post('run-one/:channelId')
  @HttpCode(202)
  async runOne(@Param('channelId') channelId: string) {
    const channel = await this.statsJobService.findChannel(channelId);
    if (!channel) {
      throw new NotFoundException('채널을 찾을 수 없습니다.');
    }
    const { started, runId } = await this.statsJobService.startOne(channel);
    return { accepted: true, started, runId, channelId: channel.id };
  }

  @Post('mtproto-test/:username')
  mtprotoTest(@Param('username') username: string) {
    return this.mtproto.testPublicUsername(username);
  }
}
