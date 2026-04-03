import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('ingredients')
export class Ingredient {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  label: string; // e.g. "white rice"

  @Column({ default: 'gram' })
  unit: string; // standardized: gram, ml

  @Column({ type: 'float', default: 100 })
  quantity: number; // default reference quantity

  @Column({ default: 'other' })
  category: string;

  @Column('jsonb')
  nutrition: {
    calories: number;
    carbs: number;
    protein: number;
    fats: number;
    micronutrients?: {
      vitamin_d?: number;
      vitamin_b12?: number;
      iron?: number;
      magnesium?: number;
      potassium?: number;
    };
    [key: string]: any;
  };

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
