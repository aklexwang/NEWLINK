import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';
import {
  isSqliteDriver,
  migrationDateTimeType,
} from './migration-column.logic';

/** 별 (12/28): 하루 1개씩 주는 앱 안 숫자 + 별마당 예감 게임 + 선물 신청 */
export class AddStars1765800000000 implements MigrationInterface {
  name = 'AddStars1765800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    const dt = migrationDateTimeType(sqlite);
    const uuid = sqlite ? 'varchar' : 'uuid';
    const uuidDefault = sqlite ? undefined : 'gen_random_uuid()';

    if (!(await queryRunner.hasTable('star_accounts'))) {
      await queryRunner.createTable(
        new Table({
          name: 'star_accounts',
          columns: [
            { name: 'telegram_id', type: 'bigint', isPrimary: true },
            { name: 'balance', type: 'integer', default: 0 },
            {
              name: 'last_daily_day',
              type: 'varchar',
              length: '10',
              isNullable: true,
            },
            { name: 'signup_given', type: 'boolean', default: false },
            { name: 'created_at', type: dt, default: 'CURRENT_TIMESTAMP' },
            { name: 'updated_at', type: dt, default: 'CURRENT_TIMESTAMP' },
          ],
        }),
      );
    }

    if (!(await queryRunner.hasTable('star_ledger'))) {
      await queryRunner.createTable(
        new Table({
          name: 'star_ledger',
          columns: [
            {
              name: 'id',
              type: uuid,
              isPrimary: true,
              isGenerated: !sqlite,
              generationStrategy: sqlite ? undefined : 'uuid',
              default: uuidDefault,
            },
            { name: 'telegram_id', type: 'bigint' },
            { name: 'delta', type: 'integer' },
            { name: 'reason', type: 'varchar', length: '16' },
            { name: 'memo', type: 'varchar', length: '200', isNullable: true },
            { name: 'created_at', type: dt, default: 'CURRENT_TIMESTAMP' },
          ],
        }),
      );
      await queryRunner.createIndex(
        'star_ledger',
        new TableIndex({
          name: 'idx_star_ledger_member',
          columnNames: ['telegram_id', 'created_at'],
        }),
      );
    }

    if (!(await queryRunner.hasTable('star_predictions'))) {
      await queryRunner.createTable(
        new Table({
          name: 'star_predictions',
          columns: [
            {
              name: 'id',
              type: uuid,
              isPrimary: true,
              isGenerated: !sqlite,
              generationStrategy: sqlite ? undefined : 'uuid',
              default: uuidDefault,
            },
            { name: 'question', type: 'varchar', length: '200' },
            { name: 'option_a', type: 'varchar', length: '60' },
            { name: 'option_b', type: 'varchar', length: '60' },
            { name: 'closes_at', type: dt },
            { name: 'status', type: 'varchar', length: '10', default: "'open'" },
            { name: 'answer', type: 'varchar', length: '1', isNullable: true },
            { name: 'total_a', type: 'integer', default: 0 },
            { name: 'total_b', type: 'integer', default: 0 },
            { name: 'settled_at', type: dt, isNullable: true },
            { name: 'created_at', type: dt, default: 'CURRENT_TIMESTAMP' },
          ],
        }),
      );
    }

    if (!(await queryRunner.hasTable('star_bets'))) {
      await queryRunner.createTable(
        new Table({
          name: 'star_bets',
          columns: [
            {
              name: 'id',
              type: uuid,
              isPrimary: true,
              isGenerated: !sqlite,
              generationStrategy: sqlite ? undefined : 'uuid',
              default: uuidDefault,
            },
            { name: 'prediction_id', type: uuid },
            { name: 'telegram_id', type: 'bigint' },
            { name: 'side', type: 'varchar', length: '1' },
            { name: 'amount', type: 'integer' },
            { name: 'payout', type: 'integer', isNullable: true },
            { name: 'created_at', type: dt, default: 'CURRENT_TIMESTAMP' },
          ],
        }),
      );
      await queryRunner.createIndex(
        'star_bets',
        new TableIndex({
          name: 'idx_star_bets_one_per_member',
          columnNames: ['prediction_id', 'telegram_id'],
          isUnique: true,
        }),
      );
    }

    if (!(await queryRunner.hasTable('star_gift_requests'))) {
      await queryRunner.createTable(
        new Table({
          name: 'star_gift_requests',
          columns: [
            {
              name: 'id',
              type: uuid,
              isPrimary: true,
              isGenerated: !sqlite,
              generationStrategy: sqlite ? undefined : 'uuid',
              default: uuidDefault,
            },
            { name: 'telegram_id', type: 'bigint' },
            { name: 'stars_at_request', type: 'integer' },
            {
              name: 'status',
              type: 'varchar',
              length: '10',
              default: "'pending'",
            },
            { name: 'memo', type: 'varchar', length: '200', isNullable: true },
            { name: 'handled_at', type: dt, isNullable: true },
            { name: 'created_at', type: dt, default: 'CURRENT_TIMESTAMP' },
          ],
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const t of [
      'star_gift_requests',
      'star_bets',
      'star_predictions',
      'star_ledger',
      'star_accounts',
    ])
      if (await queryRunner.hasTable(t)) await queryRunner.dropTable(t);
  }
}
