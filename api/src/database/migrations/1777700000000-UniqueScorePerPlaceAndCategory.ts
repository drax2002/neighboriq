import { MigrationInterface, QueryRunner } from 'typeorm';

export class UniqueScorePerPlaceAndCategory1777700000000 implements MigrationInterface {
  name = 'UniqueScorePerPlaceAndCategory1777700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Rows without a real place ID could belong to any address
    await queryRunner.query(
      `DELETE FROM "score_results" WHERE "placeId" = 'unknown-place-id'`,
    );
    // Keep only the newest row for each address and category
    await queryRunner.query(`
      DELETE FROM "score_results" older
      USING "score_results" newer
      WHERE older."placeId" = newer."placeId"
        AND older."category" = newer."category"
        AND (older."updated_at", older."id") < (newer."updated_at", newer."id")
    `);
    await queryRunner.query(
      `ALTER TABLE "score_results" ADD CONSTRAINT "UQ_score_results_place_category" UNIQUE ("placeId", "category")`,
    );
  }

  // Deleted duplicates are not restored
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "score_results" DROP CONSTRAINT "UQ_score_results_place_category"`,
    );
  }
}
