import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { ScoreCategory } from '../types/score.types';

@Entity({ name: 'score_results' })
@Unique('UQ_score_results_place_category', ['placeId', 'category'])
export class ScoreResult {
  @PrimaryGeneratedColumn()
  id: number;

  /** No longer used: scores are shared by everyone, so this is always 'global'. */
  @Column()
  ipAddress: string;

  @Column()
  placeId: string;

  @Column()
  category: ScoreCategory;

  @Column({
    type: 'decimal',
    precision: 4,
    scale: 1,
  })
  score: number;

  @Column()
  scoreSummary: string;

  @Column({ type: 'jsonb' })
  scoreMetadata: unknown;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
