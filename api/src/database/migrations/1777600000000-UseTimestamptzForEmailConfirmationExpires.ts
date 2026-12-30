import { MigrationInterface, QueryRunner } from 'typeorm';

export class UseTimestamptzForEmailConfirmationExpires1777600000000 implements MigrationInterface {
  name = 'UseTimestamptzForEmailConfirmationExpires1777600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ALTER COLUMN "emailConfirmationExpires"
      TYPE TIMESTAMPTZ
      USING "emailConfirmationExpires" AT TIME ZONE 'UTC'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ALTER COLUMN "emailConfirmationExpires"
      TYPE TIMESTAMP
      USING "emailConfirmationExpires" AT TIME ZONE 'UTC'
    `);
  }
}
