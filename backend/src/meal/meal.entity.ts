import { Entity, Column, PrimaryGeneratedColumn, ManyToOne, JoinColumn, ManyToMany, JoinTable } from 'typeorm';
import { MealPlan } from './mealplan.entity';
import { Recipe } from '../recipe/recipe.entity';

@Entity('meals')
export class Meal {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => MealPlan, mealPlan => mealPlan.meals, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'mealplan_id' })
  mealplan: MealPlan;

  @Column()
  mealplan_id: number;

  @Column()
  name: string; // e.g. "Breakfast"

  @Column()
  meal_type: string; // breakfast, lunch, dinner, snack

  @Column({ type: 'timestamp with time zone', nullable: true })
  scheduled_time: Date;

  @ManyToMany(() => Recipe)
  @JoinTable({ name: 'meal_recipes' })
  recipes: Recipe[];

  @Column('jsonb', { nullable: true })
  nutrition: {
    calories: number;
    carbs: number;
    protein: number;
    fats: number;
    [key: string]: any;
  };

  @Column('jsonb', { nullable: true })
  alternatives: number[]; // alternative recipe IDs
}
