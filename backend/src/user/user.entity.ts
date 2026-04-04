import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, OneToMany } from 'typeorm';
import { HealthProfile } from '../health/health-profile.entity';
import { FitnessGoal } from '../health/fitness-goal.entity';
import { FitnessAssessment } from '../health/fitness-assessment.entity';
import { DietaryPreference } from '../health/dietary-preference.entity';
import { ProgressSnapshot } from '../analytics/progress-snapshot.entity';
import { AiInsight } from '../ai/ai-insight.entity';
import { UserPreference } from './user-preference.entity';
import { MealPlan } from '../meal/mealplan.entity';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  email: string;

  @Column({ type: 'varchar', nullable: true })
  display_name: string | null;

  @Column({ nullable: true })
  password_hash: string;

  @Column({ default: false })
  email_verified: boolean;

  @Column({ nullable: true })
  oauth_provider: string;

  @Column({ nullable: true })
  oauth_id: string;

  @Column({ type: 'varchar', nullable: true })
  refresh_token: string | null;

  @Column({ type: 'varchar', nullable: true })
  twofa_secret: string | null;

  @Column({ default: false })
  twofa_enabled: boolean;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;

  @OneToMany(() => HealthProfile, healthProfile => healthProfile.user)
  healthProfiles: HealthProfile[];

  @OneToMany(() => FitnessGoal, fitnessGoal => fitnessGoal.user)
  fitnessGoals: FitnessGoal[];

  @OneToMany(() => FitnessAssessment, fitnessAssessment => fitnessAssessment.user)
  fitnessAssessments: FitnessAssessment[];

  @OneToMany(() => DietaryPreference, dietaryPreference => dietaryPreference.user)
  dietaryPreferences: DietaryPreference[];

  @OneToMany(() => ProgressSnapshot, progressSnapshot => progressSnapshot.user)
  progressSnapshots: ProgressSnapshot[];

  @OneToMany(() => AiInsight, aiInsight => aiInsight.user)
  aiInsights: AiInsight[];

  @OneToMany(() => UserPreference, userPreference => userPreference.user)
  userPreferences: UserPreference[];

  @OneToMany(() => MealPlan, mealPlan => mealPlan.user)
  mealPlans: MealPlan[];
}