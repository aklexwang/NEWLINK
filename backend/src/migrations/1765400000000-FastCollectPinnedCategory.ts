import { MigrationInterface, QueryRunner } from 'typeorm';
import { isSqliteDriver } from './migration-column.logic';

/** 12/17: 박제방은 6시간마다 수집 — 이미 며칠 뒤로 잡힌 다음 수집 시각을 6시간 안으로 당긴다 */
export class FastCollectPinnedCategory1765400000000 implements MigrationInterface {
  name = 'FastCollectPinnedCategory1765400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (isSqliteDriver(queryRunner.connection.options.type)) return;
    await queryRunner.query(
      `UPDATE channels SET next_collect_at = now() + interval '6 hours'
        WHERE category = '박제방' AND (next_collect_at IS NULL OR next_collect_at > now() + interval '6 hours')`,
    );
  }

  public async down(): Promise<void> {
    /* 되돌릴 필요 없음 */
  }
}
