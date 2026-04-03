import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Ingredient } from './ingredient.entity';

@Injectable()
export class IngredientService {
  constructor(
    @InjectRepository(Ingredient)
    private ingredientRepository: Repository<Ingredient>,
  ) {}

  findAll(): Promise<Ingredient[]> {
    return this.ingredientRepository.find();
  }

  findOne(id: number): Promise<Ingredient | null> {
    return this.ingredientRepository.findOneBy({ id });
  }

  create(data: Partial<Ingredient>): Promise<Ingredient> {
    const ingredient = this.ingredientRepository.create(data);
    return this.ingredientRepository.save(ingredient);
  }

  findByLabels(labels: string[]): Promise<Ingredient[]> {
    if (!labels.length) {
      return Promise.resolve([]);
    }

    return this.ingredientRepository
      .createQueryBuilder('ingredient')
      .where('LOWER(ingredient.label) IN (:...labels)', {
        labels: labels.map(l => l.toLowerCase()),
      })
      .getMany();
  }
}
