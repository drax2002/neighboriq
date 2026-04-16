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
    type: 'timestamp',
    nullable: true,
  })
  emailConfirmationExpires: Date | null;

  @Column({
    type: 'varchar',
    nullable: true,
  })
  stripeCustomerId: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
