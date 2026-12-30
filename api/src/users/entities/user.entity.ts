import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'users' })
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ unique: true })
  email: string;

  @Column()
  password: string;

  @Column({
    type: 'boolean',
    default: false,
  })
  isEmailConfirmed: boolean;

  @Column({
    type: 'varchar',
    nullable: true,
  })
  emailConfirmationToken: string | null;

  @Column({
    type: 'timestamptz',
    nullable: true,
  })
  emailConfirmationExpires: Date | null;

  @Column({
    type: 'varchar',
    nullable: true,
  })
  stripeCustomerId: string | null;

  @Column({ type: 'boolean', default: false })
  isOnboarded: boolean;

  @Column({ type: 'varchar', nullable: true })
  housingIntent: 'buy' | 'rent' | null;

  @Column({ type: 'boolean', nullable: true })
  isStudent: boolean | null;

  @Column({ type: 'varchar', nullable: true })
  university: string | null;

  @Column({ type: 'simple-json', nullable: true })
  preferences: string[] | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
