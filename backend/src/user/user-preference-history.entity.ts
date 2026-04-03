import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn } from 'typeorm';

@Entity('user_preference_history')
export class UserPreferenceHistory {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  user_id: number;

  @Column('jsonb')
  snapshot: Record<string, any>;

  @Column({ default: 'preferences_update' })
  source: string;

  @CreateDateColumn()
  created_at: Date;
}
