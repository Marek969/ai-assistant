import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, OneToMany, JoinColumn } from 'typeorm';
import { User } from '../user/user.entity';
import { Meal } from './meal.entity';

@Entity('mealplans')
export class MealPlan {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, user => user.mealPlans, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column()
  user_id: number;

  @Column({ default: 'daily' })
  duration: string; // daily, weekly

  @Column({ type: 'date' })
  date: string; // ISO 8601

  @Column({ default: '1.0' })
  version: string;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;

  @OneToMany(() => Meal, meal => meal.mealplan, { cascade: true })
  meals: Meal[];

  @Column({ type: 'float', nullable: true })
  nutritional_balance_score: number;

  @Column({ type: 'float', nullable: true })
  diversity_index: number;

  @Column('jsonb', { nullable: true })
  micronutrient_coverage: {
    percentage: number;
    deficiencies: string[];
    excess: string[];
  };

  @Column('jsonb', { nullable: true })
  weekly_trends: object;

  @Column('jsonb', { nullable: true })
  sustainability_metrics: object;

  @Column('jsonb', { nullable: true })
  shopping_list: Record<string, Array<{ item: string; quantity: number; unit: string }>>;

  @Column({ nullable: true })
  parent_version_id: string;
}
