import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';
import {
  isSqliteDriver,
  migrationDateTimeType,
} from './migration-column.logic';

/** 가입할 때 비상 공지 채널(@telelink119) 입장이 확인된 시각 (12/17) */
export class AddUserNoticeChannelJoined1765300000000 implements MigrationInterface {
  name = 'AddUserNoticeChannelJoined1765300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('users', 'notice_channel_joined_at'))
      return;
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    await queryRunner.addColumn(
      'users',
      new TableColumn({
        name: 'notice_channel_joined_at',
        type: migrationDateTimeType(sqlite),
        isNullable: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('users', 'notice_channel_joined_at'))
      await queryRunner.dropColumn('users', 'notice_channel_joined_at');
  }
}
