import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../user/user.entity';
import { encryptedTransformer } from '../common/encryption.transformer';

@Entity('health_profiles')
export class HealthProfile {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, user => user.healthProfiles, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column()
  user_id: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<number>() })
  age: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string>() })
  gender: string;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<number>() })
  height_cm: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<number>() })
  weight_kg: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string>() })
  occupation_type: string;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string>() })
  activity_level: string;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}