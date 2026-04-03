import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, ManyToMany, JoinTable } from 'typeorm';
import { Ingredient } from './ingredient.entity';

@Entity('recipes')
export class Recipe {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @Column()
  cuisine: string;

  @Column()
  meal: string; // breakfast, lunch, dinner, snack

  @Column({ type: 'int', default: 1 })
  servings: number;

  @ManyToMany(() => Ingredient)
  @JoinTable({ name: 'recipe_ingredients' })
  ingredients: Ingredient[];

  @Column('text')
  summary: string;

  @Column({ type: 'int', default: 0 })
  time: number; // in minutes

  @Column({ default: 'easy' })
  difficulty_level: string;

  @Column('text', { array: true, default: '{}' })
  dietary_tags: string[];

  @Column({ default: '' })
  source: string;

  @Column({ default: '' })
  img: string;

  @Column('jsonb')
  preparation: Array<{
    step: string;
    description: string;
    ingredients: string[];
  }>;

  @Column('jsonb', { nullable: true })
  ingredient_details: Array<{
    id: number;
    label: string;
    quantity: number;
    unit: string;
  }>;

  @Column('jsonb', { nullable: true })
  nutrition_summary: {
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
    micronutrients?: Record<string, number>;
  };

  @Column({ type: 'int', nullable: true })
  glycemic_index: number;

  @Column('jsonb', { nullable: true })
  antioxidant_profile: {
    polyphenols: string;
    flavonoids: string;
    carotenoids: string;
  };

  @Column({ type: 'float', nullable: true })
  nutrient_density_score: number;

  @Column({ nullable: true })
  processing_level: string;

  @Column('jsonb', { nullable: true })
  environmental_impact: {
    carbon_footprint: string;
    water_usage: string;
  };

  @Column({ type: 'int', nullable: true })
  satiety_index: number;

  @Column({ type: 'float', default: 0 })
  avg_rating: number;

  @Column({ type: 'int', default: 0 })
  review_count: number;

  @Column({ type: 'boolean', default: false })
  community_verified: boolean;

  @Column('jsonb', { nullable: true })
  embedding: number[] | null;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
