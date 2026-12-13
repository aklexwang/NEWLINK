import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Notice } from './notice.entity';
import {
  AdminNoticesController,
  NoticesController,
} from './notices.controller';
import { NoticesService } from './notices.service';
import { StoredImagesModule } from '../stored-images/stored-images.module';

@Module({
  imports: [TypeOrmModule.forFeature([Notice]), StoredImagesModule],
  controllers: [NoticesController, AdminNoticesController],
  providers: [NoticesService],
})
export class NoticesModule {}
