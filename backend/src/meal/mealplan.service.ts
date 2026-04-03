import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MealPlan } from './mealplan.entity';

@Injectable()
export class MealPlanService {
  constructor(
    @InjectRepository(MealPlan)
    private mealPlanRepository: Repository<MealPlan>,
  ) {}

  findAll(): Promise<MealPlan[]> {
    return this.mealPlanRepository.find({ relations: ['meals'] });
  }

  findOne(id: number): Promise<MealPlan | null> {
    return this.mealPlanRepository.findOne({ where: { id }, relations: ['meals'] });
  }

  create(data: Partial<MealPlan>): Promise<MealPlan> {
    const mealPlan = this.mealPlanRepository.create(data);
    return this.mealPlanRepository.save(mealPlan);
  }
}
