import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../user/user.entity';
import { encryptedTransformer } from '../common/encryption.transformer';

@Entity('ai_insights')
export class AiInsight {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, user => user.aiInsights, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column()
  user_id: number;

  @Column({ nullable: true })
  insight_type: string; // e.g., 'health_analysis', 'progress_feedback'

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string>() })
  content: string;

  @Column({ nullable: true, default: 'medium' })
  priority: string; // 'high', 'medium', 'low'

  @CreateDateColumn()
  created_at: Date;
}