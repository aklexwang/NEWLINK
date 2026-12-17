import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './user.entity';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { UserPhotoService } from './user-photo.service';
import { NoticeChannelService } from './notice-channel.service';

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [UsersController],
  providers: [UsersService, UserPhotoService, NoticeChannelService],
  exports: [UsersService, UserPhotoService, NoticeChannelService],
})
export class UsersModule {}
