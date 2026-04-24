import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddScoreResults1777200000000 implements MigrationInterface {
  name = 'AddScoreResults1777200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "score_results" (
        "id" SERIAL NOT NULL,
        "ipAddress" character varying NOT NULL,
        "placeId" character varying NOT NULL,
        "category" character varying NOT NULL,
        "scoreMetadata" jsonb NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_score_results_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_score_results_place_id" ON "score_results" ("placeId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_score_results_category" ON "score_results" ("category")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_score_results_category"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_score_results_place_id"`);
    await queryRunner.query(`DROP TABLE "score_results"`);
  }
}
