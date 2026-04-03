import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../user/user.entity';
import { encryptedTransformer } from '../common/encryption.transformer';

@Entity('fitness_assessments')
export class FitnessAssessment {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, user => user.fitnessAssessments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column()
  user_id: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<number>() })
  weekly_activity_days: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string[]>() })
  exercise_types: string[]; // e.g., ['cardio', 'strength']

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string>() })
  session_duration: string; // e.g., '15-30min'

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string>() })
  fitness_level: string; // 'beginner', 'intermediate', 'advanced'

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string>() })
  preferred_environment: string; // 'home', 'gym', 'outdoors'

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string>() })
  preferred_time: string; // 'morning', 'afternoon', 'evening'

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<number>() })
  endurance_minutes: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<number>() })
  pushups_count: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<number>() })
  squats_count: number;

  @CreateDateColumn()
  created_at: Date;
}