import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableColumn,
  TableIndex,
} from 'typeorm';
import {
  isSqliteDriver,
  migrationBoolDefault,
  migrationDateTimeType,
} from './migration-column.logic';

/**
 * 고른 방 사진 저장 (12/17 사장님 결정): 운영자와 협의된 방만 어드민이 켠다.
 * channels.save_photos + saved_post_photos(작게 줄인 사진, 오래된 것부터 지움). 영상은 저장하지 않는다.
 */
export class AddSavedPostPhotos1765100000000 implements MigrationInterface {
  name = 'AddSavedPostPhotos1765100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const sqlite = isSqliteDriver(queryRunner.connection.options.type);
    if (!(await queryRunner.hasColumn('channels', 'save_photos')))
      await queryRunner.addColumn(
        'channels',
        new TableColumn({
          name: 'save_photos',
          type: 'boolean',
          default: migrationBoolDefault(sqlite, false),
        }),
      );
    if (await queryRunner.hasTable('saved_post_photos')) return;
    await queryRunner.createTable(
      new Table({
        name: 'saved_post_photos',
        columns: [
          { name: 'id', type: 'varchar', length: '36', isPrimary: true },
          { name: 'channel_id', type: 'varchar', length: '36' },
          { name: 'message_id', type: 'integer' },
          { name: 'idx', type: 'integer', default: 0 },
          {
            name: 'mime',
            type: 'varchar',
            length: '20',
            default: "'image/jpeg'",
          },
          { name: 'bytes', type: 'integer', default: 0 },
          { name: 'data', type: sqlite ? 'blob' : 'bytea' },
          { name: 'created_at', type: migrationDateTimeType(sqlite) },
        ],
      }),
    );
    await queryRunner.createIndex(
      'saved_post_photos',
      new TableIndex({
        name: 'uq_saved_post_photos',
        columnNames: ['channel_id', 'message_id', 'idx'],
        isUnique: true,
      }),
    );
    await queryRunner.createIndex(
      'saved_post_photos',
      new TableIndex({
        name: 'idx_saved_post_photos_created',
        columnNames: ['created_at'],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('saved_post_photos'))
      await queryRunner.dropTable('saved_post_photos');
    if (await queryRunner.hasColumn('channels', 'save_photos'))
      await queryRunner.dropColumn('channels', 'save_photos');
  }
}
