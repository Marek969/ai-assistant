import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../user/user.entity';
import { encryptedTransformer } from '../common/encryption.transformer';

@Entity('dietary_preferences')
export class DietaryPreference {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, user => user.dietaryPreferences, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column()
  user_id: number;

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string[]>() })
  preferences: string[]; // e.g., ['vegetarian', 'vegan']

  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer<string[]>() })
  restrictions: string[]; // e.g., ['dairy_free', 'gluten_free']

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}