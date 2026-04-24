import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ScoreCategory } from '../types/score.types';

@Entity({ name: 'score_results' })
export class ScoreResult {
  @PrimaryGeneratedColumn()
  id: number;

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
