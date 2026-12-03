import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';
import {
  isSqliteDriver,
  migrationDateTimeType,
} from './migration-column.logic';

/** 초대링크 죽음 표시 + 마지막 확인 시각 */
export class AddChannelInviteDead1763300000000 implements MigrationInterface {
  name = 'AddChannelInviteDead1763300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const dt = migrationDateTimeType(
      isSqliteDriver(queryRunner.connection.options.type),
    );
    for (const name of ['invite_dead_at', 'invite_checked_at']) {
      if (!(await queryRunner.hasColumn('channels', name)))
        await queryRunner.addColumn(
          'channels',
          new TableColumn({ name, type: dt, isNullable: true }),
        );
    }
    // 이미 만료로 잡혀 있던 방은 그 시점부터 죽은 것으로 둔다
    await queryRunner.query(
      "UPDATE channels SET invite_dead_at = last_collected_at WHERE collect_status = 'invite_expired' AND invite_dead_at IS NULL",
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const name of ['invite_checked_at', 'invite_dead_at']) {
      if (await queryRunner.hasColumn('channels', name))
        await queryRunner.dropColumn('channels', name);
    }
  }
}
