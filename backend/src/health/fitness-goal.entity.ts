import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../user/user.entity';
import { encryptedTransformer } from '../common/encryption.transformer';

@Entity('fitness_goals')
export class FitnessGoal {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, user => user.fitnessGoals, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column()
  user_id: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string>() })
  goal_type: string; // e.g., 'weight_loss', 'muscle_gain', 'general_fitness'

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<number>() })
  target_weight_kg: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string>() })
  target_activity_level: string; // e.g., 'moderate', 'active'

  @CreateDateColumn()
  created_at: Date;
}