import { Entity, Column, PrimaryGeneratedColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from './user.entity';

@Entity('user_preferences')
export class UserPreference {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, user => user.userPreferences, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column()
  user_id: number;

  @Column({ default: false })
  data_consent_given: boolean;

  @Column({ type: 'timestamp', nullable: true })
  consent_date: Date | null;

  @Column({ default: true })
  use_for_ai_insights: boolean;

  @Column({ default: true })
  use_for_analytics: boolean;

  @Column({ default: false })
  share_anonymized_data: boolean;

  @Column({ default: false })
  public_profile_visible: boolean;

  @Column({ default: true })
  email_notifications_enabled: boolean;

  @Column({ default: true })
  notify_milestones: boolean;

  @Column({ default: true })
  notify_weekly_summary: boolean;

  @Column({ default: false })
  notify_reminders: boolean;

  @Column({ type: 'varchar', default: 'weekly' })
  notification_frequency: 'daily' | 'weekly' | 'monthly';
  // --- Nutrition & Meal Planning fields ---
  @Column('text', { array: true, default: '{}' })
  dietary_restrictions: string[];

  @Column('text', { array: true, default: '{}' })
  allergies: string[];

  @Column('text', { array: true, default: '{}' })
  disliked_ingredients: string[];

  @Column('text', { array: true, default: '{}' })
  cuisine_preferences: string[];

  @Column({ type: 'int', nullable: true })
  calorie_target: number;

  @Column('jsonb', { nullable: true })
  macronutrient_targets: {
    protein: number;
    carbs: number;
    fats: number;
  };

  @Column({ type: 'int', nullable: true })
  meals_per_day: number;

  @Column('jsonb', { nullable: true })
  preferred_meal_times: {
    [meal: string]: string; // ISO 8601 time
  };

  @Column({ default: 'UTC' })
  timezone: string;
}