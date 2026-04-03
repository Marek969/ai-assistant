import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { ProgressSnapshot } from './progress-snapshot.entity';
import { HealthService } from '../health/health.service';

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(ProgressSnapshot)
    private progressSnapshotRepository: Repository<ProgressSnapshot>,
    private healthService: HealthService,
  ) {}

  async createSnapshot(userId: number): Promise<ProgressSnapshot> {
    const profile = await this.healthService.getHealthProfile(userId).catch(() => null);
    const wellnessScore = await this.healthService.calculateWellnessScore(userId);
    const assessment = await this.healthService.getFitnessAssessment(userId);

    const bmi = profile?.height_cm && profile?.weight_kg
      ? this.healthService.calculateBMI(profile.height_cm, profile.weight_kg)
      : null;

    const snapshot = this.progressSnapshotRepository.create({
      user_id: userId,
      weight_kg: profile?.weight_kg || null,
      bmi: bmi || null,
      wellness_score: wellnessScore || null,
      activity_days: assessment?.weekly_activity_days || 0,
      recorded_at: new Date(),
    } as any);

    try {
      const saved = await this.progressSnapshotRepository.save(snapshot);
      return Array.isArray(saved) ? saved[0] : saved;
    } catch (error: any) {
      if (error?.code === '23505') {
        const latest = await this.progressSnapshotRepository.findOne({
          where: { user_id: userId },
          order: { recorded_at: 'DESC' },
        });
        if (latest) {
          return latest;
        }
      }
      throw error;
    }
  }

  async getWeightHistory(userId: number, startDate?: Date, endDate?: Date): Promise<ProgressSnapshot[]> {
    const where: any = { user_id: userId };
    
    if (startDate && endDate) {
      where.recorded_at = Between(startDate, endDate);
    }

    return this.progressSnapshotRepository.find({
      where,
      order: { recorded_at: 'ASC' },
    });
  }

  private calculateGoalProgressPercentage(goal: any, profile: any, baselineSnapshot: ProgressSnapshot | null): number {
    const currentWeight = profile?.weight_kg != null ? Number(profile.weight_kg) : null;
    const targetWeight = goal?.target_weight_kg != null ? Number(goal.target_weight_kg) : null;
    const initialWeight = baselineSnapshot?.weight_kg != null
      ? Number(baselineSnapshot.weight_kg)
      : currentWeight;

    if (goal?.goal_type === 'weight_loss' && currentWeight != null && targetWeight != null && initialWeight != null) {
      if (currentWeight <= targetWeight) return 100;
      const denominator = initialWeight - targetWeight;
      if (denominator <= 0) return 0;
      return Math.max(0, Math.min(100, ((initialWeight - currentWeight) / denominator) * 100));
    }

    if (goal?.goal_type === 'muscle_gain' && currentWeight != null && targetWeight != null && initialWeight != null) {
      if (currentWeight >= targetWeight) return 100;
      const denominator = targetWeight - initialWeight;
      if (denominator <= 0) return 0;
      return Math.max(0, Math.min(100, ((currentWeight - initialWeight) / denominator) * 100));
    }

    if (goal?.goal_type === 'general_fitness' && goal?.target_activity_level && profile?.activity_level) {
      const levels = ['sedentary', 'light', 'moderate', 'active', 'very_active'];
      const currentIndex = levels.indexOf(profile.activity_level);
      const targetIndex = levels.indexOf(goal.target_activity_level);
      if (currentIndex >= 0 && targetIndex >= 0) {
        if (currentIndex >= targetIndex) return 100;
        return Math.max(0, Math.min(100, (currentIndex / Math.max(targetIndex, 1)) * 100));
      }
    }

    return 0;
  }

  async getWeeklySummary(userId: number): Promise<any> {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 7);

    const snapshots = await this.getWeightHistory(userId, startDate, endDate);
    const goals = await this.healthService.getFitnessGoals(userId);
    const profile = await this.healthService.getHealthProfile(userId).catch(() => null);
    const baselineSnapshot = await this.progressSnapshotRepository.findOne({
      where: { user_id: userId },
      order: { recorded_at: 'ASC' },
    });

    return {
      period: 'weekly',
      start_date: startDate,
      end_date: endDate,
      activity_days: snapshots.length > 0 ? snapshots[snapshots.length - 1].activity_days : 0,
      wellness_score_change: snapshots.length > 1
        ? snapshots[snapshots.length - 1].wellness_score - snapshots[0].wellness_score
        : 0,
      weight_change: snapshots.length > 1
        ? Number(snapshots[snapshots.length - 1].weight_kg) - Number(snapshots[0].weight_kg)
        : 0,
      current_weight: profile?.weight_kg ?? null,
      current_wellness_score: snapshots.length > 0 ? snapshots[snapshots.length - 1].wellness_score : 0,
      goals_progress: goals.map(goal => ({
        goal_type: goal.goal_type,
        target_weight: goal.target_weight_kg,
        current_weight: profile?.weight_kg ?? null,
        progress_percentage: this.calculateGoalProgressPercentage(goal, profile, baselineSnapshot),
      })),
    };
  }

  async getMonthlySummary(userId: number): Promise<any> {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setMonth(startDate.getMonth() - 1);

    const snapshots = await this.getWeightHistory(userId, startDate, endDate);
    const goals = await this.healthService.getFitnessGoals(userId);
    const profile = await this.healthService.getHealthProfile(userId).catch(() => null);
    const baselineSnapshot = await this.progressSnapshotRepository.findOne({
      where: { user_id: userId },
      order: { recorded_at: 'ASC' },
    });

    return {
      period: 'monthly',
      start_date: startDate,
      end_date: endDate,
      activity_days: snapshots.length > 0 ? snapshots[snapshots.length - 1].activity_days : 0,
      wellness_score_change: snapshots.length > 1
        ? snapshots[snapshots.length - 1].wellness_score - snapshots[0].wellness_score
        : 0,
      weight_change: snapshots.length > 1
        ? Number(snapshots[snapshots.length - 1].weight_kg) - Number(snapshots[0].weight_kg)
        : 0,
      current_weight: profile?.weight_kg ?? null,
      current_wellness_score: snapshots.length > 0 ? snapshots[snapshots.length - 1].wellness_score : 0,
      goals_progress: goals.map(goal => ({
        goal_type: goal.goal_type,
        target_weight: goal.target_weight_kg,
        current_weight: profile?.weight_kg ?? null,
        progress_percentage: this.calculateGoalProgressPercentage(goal, profile, baselineSnapshot),
      })),
    };
  }

  async getProgressChart(userId: number, days: number = 30): Promise<any> {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const snapshots = await this.getWeightHistory(userId, startDate, endDate);

    return {
      weight_data: snapshots.map(s => ({
        date: s.recorded_at,
        weight: s.weight_kg,
        bmi: s.bmi,
      })),
      wellness_score_data: snapshots.map(s => ({
        date: s.recorded_at,
        score: s.wellness_score,
      })),
      activity_data: snapshots.map(s => ({
        date: s.recorded_at,
        days: s.activity_days,
      })),
    };
  }
}
