import { MigrationInterface, QueryRunner, TableIndex } from 'typeorm';

/** 방별 최근 글 찾기를 빠르게: (channel_id, posted_at) 묶음 색인 */
export class AddChannelPostsChannelPostedIndex1763200000000 implements MigrationInterface {
  name = 'AddChannelPostsChannelPostedIndex1763200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('channel_posts');
    if (!table) return;
    if (
      table.indices.some((i) => i.name === 'idx_channel_posts_channel_posted')
    )
      return;
    await queryRunner.createIndex(
      'channel_posts',
      new TableIndex({
        name: 'idx_channel_posts_channel_posted',
        columnNames: ['channel_id', 'posted_at'],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('channel_posts');
    if (
      table?.indices.some((i) => i.name === 'idx_channel_posts_channel_posted')
    )
      await queryRunner.dropIndex(
        'channel_posts',
        'idx_channel_posts_channel_posted',
      );
  }
}
