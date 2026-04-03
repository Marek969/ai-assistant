import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { HealthProfile } from './health-profile.entity';
import { FitnessGoal } from './fitness-goal.entity';
import { FitnessAssessment } from './fitness-assessment.entity';
import { DietaryPreference } from './dietary-preference.entity';
import { ProgressSnapshot } from '../analytics/progress-snapshot.entity';
import { MealPlan } from '../meal/mealplan.entity';

@Injectable()
export class HealthService {
  constructor(
    @InjectRepository(HealthProfile)
    private healthProfileRepository: Repository<HealthProfile>,
    @InjectRepository(FitnessGoal)
    private fitnessGoalRepository: Repository<FitnessGoal>,
    @InjectRepository(FitnessAssessment)
    private fitnessAssessmentRepository: Repository<FitnessAssessment>,
    @InjectRepository(DietaryPreference)
    private dietaryPreferenceRepository: Repository<DietaryPreference>,
    @InjectRepository(ProgressSnapshot)
    private progressSnapshotRepository: Repository<ProgressSnapshot>,
    @InjectRepository(MealPlan)
    private mealPlanRepository: Repository<MealPlan>,
  ) {}

  private validateProfileData(data: Partial<HealthProfile>): void {
    if (data.age !== undefined && (Number(data.age) < 1 || Number(data.age) > 120)) {
      throw new BadRequestException('Age must be between 1 and 120');
    }

    if (data.height_cm !== undefined && (Number(data.height_cm) < 50 || Number(data.height_cm) > 300)) {
      throw new BadRequestException('Height must be between 50 and 300 cm');
    }

    if (data.weight_kg !== undefined && (Number(data.weight_kg) <= 0 || Number(data.weight_kg) > 500)) {
      throw new BadRequestException('Weight must be between 0 and 500 kg');
    }

    if (data.height_cm !== undefined && data.weight_kg !== undefined) {
      const bmi = this.calculateBMI(Number(data.height_cm), Number(data.weight_kg));
      if (bmi <= 0 || bmi > 100) {
        throw new BadRequestException('Invalid BMI values. Please check height and weight.');
      }
    }
  }

  async createHealthProfile(userId: number, data: Partial<HealthProfile>): Promise<HealthProfile> {
    const existing = await this.healthProfileRepository.findOne({ where: { user_id: userId } });

    // Normalize data - convert to standard units (cm, kg)
    const normalizedData: any = { ...data };
    if (normalizedData.height_cm !== undefined) {
      normalizedData.height_cm = Number(normalizedData.height_cm);
    }
    if (normalizedData.weight_kg !== undefined) {
      normalizedData.weight_kg = Number(normalizedData.weight_kg);
    }

    this.validateProfileData(normalizedData);

    const profile: HealthProfile = existing
      ? this.healthProfileRepository.merge(existing, normalizedData)
      : this.healthProfileRepository.create({ ...normalizedData, user_id: userId } as HealthProfile);
    const saved = await this.healthProfileRepository.save(profile);
    return Array.isArray(saved) ? saved[0] : saved;
  }

  async getHealthProfile(userId: number): Promise<HealthProfile> {
    const profile = await this.healthProfileRepository.findOne({ where: { user_id: userId } });
    if (!profile) {
      throw new NotFoundException('Health profile not found');
    }
    return profile;
  }

  async updateHealthProfile(userId: number, data: Partial<HealthProfile>): Promise<HealthProfile> {
    const profile = await this.getHealthProfile(userId);
    
    // Normalize data before saving
    if (data.height_cm !== undefined) {
      data.height_cm = Number(data.height_cm);
    }
    if (data.weight_kg !== undefined) {
      data.weight_kg = Number(data.weight_kg);
    }

    const merged = { ...profile, ...data };
    this.validateProfileData(merged);
    
    Object.assign(profile, data);
    return this.healthProfileRepository.save(profile);
  }

  // Fitness Goal CRUD
  async createFitnessGoal(userId: number, data: Partial<FitnessGoal>): Promise<FitnessGoal> {
    const existing = await this.fitnessGoalRepository.findOne({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
    });
    const goal: FitnessGoal = existing
      ? this.fitnessGoalRepository.merge(existing, data)
      : this.fitnessGoalRepository.create({ ...data, user_id: userId } as FitnessGoal);
    return this.fitnessGoalRepository.save(goal);
  }

  async getFitnessGoals(userId: number): Promise<FitnessGoal[]> {
    return this.fitnessGoalRepository.find({ where: { user_id: userId }, order: { created_at: 'DESC' } });
  }

  async createFitnessAssessment(userId: number, data: Partial<FitnessAssessment>): Promise<FitnessAssessment> {
    const existing = await this.fitnessAssessmentRepository.findOne({ where: { user_id: userId } });
    const assessment: FitnessAssessment = existing
      ? this.fitnessAssessmentRepository.merge(existing, data)
      : this.fitnessAssessmentRepository.create({ ...data, user_id: userId } as FitnessAssessment);
    return this.fitnessAssessmentRepository.save(assessment);
  }

  async createDietaryPreference(userId: number, data: Partial<DietaryPreference>): Promise<DietaryPreference> {
    const existing = await this.dietaryPreferenceRepository.findOne({ where: { user_id: userId } });
    const preference: DietaryPreference = existing
      ? this.dietaryPreferenceRepository.merge(existing, data)
      : this.dietaryPreferenceRepository.create({ ...data, user_id: userId } as DietaryPreference);
    return this.dietaryPreferenceRepository.save(preference);
  }

  async getFitnessAssessment(userId: number): Promise<FitnessAssessment | null> {
    return this.fitnessAssessmentRepository.findOne({ where: { user_id: userId } });
  }

  async getDietaryPreferences(userId: number): Promise<DietaryPreference[]> {
    return this.dietaryPreferenceRepository.find({ where: { user_id: userId } });
  }

  calculateBMI(heightCm: number, weightKg: number): number {
    const heightM = heightCm / 100;
    return weightKg / (heightM * heightM);
  }

  getBMIClassification(bmi: number): string {
    if (bmi < 18.5) return 'underweight';
    if (bmi < 25) return 'normal';
    if (bmi < 30) return 'overweight';
    return 'obese';
  }

  async calculateWellnessScore(userId: number): Promise<number> {
    const profile = await this.healthProfileRepository.findOne({ where: { user_id: userId } });
    if (!profile || !profile.height_cm || !profile.weight_kg) return 0;

    const goals = await this.getFitnessGoals(userId);
    const assessment = await this.fitnessAssessmentRepository.findOne({ where: { user_id: userId } });

    const bmi = this.calculateBMI(profile.height_cm, profile.weight_kg);
    const bmiScore = this.getBMIScore(bmi);
    const activityScore = this.getActivityScore(assessment?.weekly_activity_days || 0);
    const progressScore = await this.getProgressScore(userId, goals);
    const habitsScore = this.getHabitsScore(assessment);
    const nutritionScore = await this.getNutritionAdherenceScore(userId, goals[0]);

    return Math.round((bmiScore * 0.25 + activityScore * 0.25 + progressScore * 0.2 + habitsScore * 0.15 + nutritionScore * 0.15) * 100);
  }

  private async getNutritionAdherenceScore(userId: number, primaryGoal?: FitnessGoal): Promise<number> {
    const plans = await this.mealPlanRepository.find({
      where: { user_id: userId },
      relations: ['meals'],
      order: { created_at: 'DESC' },
      take: 7,
    });

    if (!plans.length) {
      return 0.5;
    }

    const profile = await this.getHealthProfile(userId).catch(() => null);
    const estimatedTarget = profile?.weight_kg
      ? Math.max(1200, Math.round(Number(profile.weight_kg) * 30))
      : 2000;

    const goalType = String(primaryGoal?.goal_type || 'general_fitness');
    const targetCalories = goalType === 'weight_loss'
      ? estimatedTarget - 250
      : goalType === 'muscle_gain'
        ? estimatedTarget + 200
        : estimatedTarget;

    let total = 0;
    for (const plan of plans) {
      const calories = (plan.meals || []).reduce((sum, meal) => sum + Number(meal.nutrition?.calories || 0), 0);
      const delta = Math.abs(calories - targetCalories);
      const ratio = Math.max(0, 1 - (delta / Math.max(1, targetCalories * 0.35)));
      total += ratio;
    }

    return Math.max(0, Math.min(1, total / plans.length));
  }

  private getBMIScore(bmi: number): number {
    if (bmi >= 18.5 && bmi < 25) return 1;
    if (bmi >= 17 && bmi < 30) return 0.8;
    if (bmi >= 16 && bmi < 35) return 0.6;
    return 0.4;
  }

  private getActivityScore(days: number): number {
    if (days >= 5) return 1;
    if (days >= 3) return 0.8;
    if (days >= 1) return 0.6;
    return 0.4;
  }

  private async getProgressScore(userId: number, goals: FitnessGoal[]): Promise<number> {
    if (goals.length === 0) return 0.5;

    const profile = await this.getHealthProfile(userId);
    const baselineSnapshot = await this.progressSnapshotRepository.findOne({
      where: { user_id: userId },
      order: { recorded_at: 'ASC' },
    });
    let totalProgress = 0;

    for (const goal of goals) {
      if (goal.goal_type === 'weight_loss' || goal.goal_type === 'muscle_gain') {
        if (goal.target_weight_kg && profile.weight_kg) {
          const currentWeight = Number(profile.weight_kg);
          const targetWeight = Number(goal.target_weight_kg);
          const initialWeight = baselineSnapshot?.weight_kg != null
            ? Number(baselineSnapshot.weight_kg)
            : currentWeight;

          if (goal.goal_type === 'weight_loss') {
            const denominator = initialWeight - targetWeight;
            const progress = denominator <= 0
              ? (currentWeight <= targetWeight ? 1 : 0)
              : Math.max(0, Math.min(1, (initialWeight - currentWeight) / denominator));
            totalProgress += progress;
          } else {
            const denominator = targetWeight - initialWeight;
            const progress = denominator <= 0
              ? (currentWeight >= targetWeight ? 1 : 0)
              : Math.max(0, Math.min(1, (currentWeight - initialWeight) / denominator));
            totalProgress += progress;
          }
        }
      } else {
        // General fitness - check activity level progress
        if (goal.target_activity_level && profile.activity_level) {
          const levels = ['sedentary', 'light', 'moderate', 'active', 'very_active'];
          const currentIndex = levels.indexOf(profile.activity_level);
          const targetIndex = levels.indexOf(goal.target_activity_level);
          if (currentIndex >= 0 && targetIndex >= 0) {
            const progress = Math.max(0, Math.min(1, currentIndex / Math.max(targetIndex, 1)));
            totalProgress += progress;
          }
        }
      }
    }
    
    return goals.length > 0 ? Math.min(1, totalProgress / goals.length) : 0.5;
  }

  private getHabitsScore(assessment: FitnessAssessment | null): number {
    if (!assessment) return 0.5;
    let score = 0.5;
    if (assessment.fitness_level === 'advanced') score += 0.2;
    else if (assessment.fitness_level === 'intermediate') score += 0.1;
    return Math.min(score, 1);
  }
}