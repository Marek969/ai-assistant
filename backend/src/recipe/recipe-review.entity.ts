import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('recipe_reviews')
export class RecipeReview {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  recipe_id: number;

  @Column({ type: 'int' })
  user_id: number;

  @Column({ type: 'int' })
  rating: number;

  @Column({ type: 'text', default: '' })
  comment: string;

  @Column({ type: 'boolean', default: false })
  approved: boolean;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
