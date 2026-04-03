import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Meal } from './meal.entity';

@Injectable()
export class MealService {
  constructor(
    @InjectRepository(Meal)
    private mealRepository: Repository<Meal>,
  ) {}

  findAll(): Promise<Meal[]> {
    return this.mealRepository.find({ relations: ['recipes'] });
  }

  findOne(id: number): Promise<Meal | null> {
    return this.mealRepository.findOne({ where: { id }, relations: ['recipes'] });
  }

  create(data: Partial<Meal>): Promise<Meal> {
    const meal = this.mealRepository.create(data);
    return this.mealRepository.save(meal);
  }
}
