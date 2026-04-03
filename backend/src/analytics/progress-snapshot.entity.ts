import { Entity, Column, PrimaryGeneratedColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { User } from '../user/user.entity';
import { encryptedTransformer } from '../common/encryption.transformer';

@Entity('progress_snapshots')
@Index(['user_id', 'recorded_at'], { unique: true })
export class ProgressSnapshot {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, user => user.progressSnapshots, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column()
  user_id: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<number>() })
  weight_kg: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<number>() })
  bmi: number | null;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<number>() })
  wellness_score: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<number>() })
  activity_days: number;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  recorded_at: Date;
}