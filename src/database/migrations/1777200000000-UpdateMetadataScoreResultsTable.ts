import { MigrationInterface, QueryRunner } from 'typeorm';

export class UpdateMetadataScoreResultsTable1777200000000 implements MigrationInterface {
  name = 'UpdateMetadataScoreResultsTable1777200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "score_results" ADD "score" numeric(4,1) NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "score_results" ADD "scoreSummary" character varying NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "score_results" DROP COLUMN "scoreSummary"`,
    );
    await queryRunner.query(`ALTER TABLE "score_results" DROP COLUMN "score"`);
  }
}
