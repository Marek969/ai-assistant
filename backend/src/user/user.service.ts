import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './user.entity';
import { UserPreference } from './user-preference.entity';
import { UserPreferenceHistory } from './user-preference-history.entity';
import { HealthService } from '../health/health.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { AiService } from '../ai/ai.service';

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectRepository(UserPreference)
    private userPreferenceRepository: Repository<UserPreference>,
    @InjectRepository(UserPreferenceHistory)
    private userPreferenceHistoryRepository: Repository<UserPreferenceHistory>,
    private healthService: HealthService,
    private analyticsService: AnalyticsService,
    private aiService: AiService,
  ) {}

  async getUserPreferences(userId: number): Promise<UserPreference> {
    let preferences = await this.userPreferenceRepository.findOne({ where: { user_id: userId } });
    if (!preferences) {
      preferences = this.userPreferenceRepository.create({
        user_id: userId,
        data_consent_given: false,
        use_for_ai_insights: false,
        use_for_analytics: false,
        share_anonymized_data: false,
        public_profile_visible: false,
        email_notifications_enabled: true,
        notify_milestones: true,
        notify_weekly_summary: true,
        notify_reminders: false,
        notification_frequency: 'weekly',
        dietary_restrictions: [],
        allergies: [],
        disliked_ingredients: [],
        cuisine_preferences: [],
        calorie_target: 2000,
        macronutrient_targets: { protein: 110, carbs: 220, fats: 65 },
        meals_per_day: 3,
        preferred_meal_times: {
          breakfast: '2024-01-01T08:00:00Z',
          lunch: '2024-01-01T12:30:00Z',
          dinner: '2024-01-01T19:00:00Z',
        },
        timezone: 'UTC',
      });
      await this.userPreferenceRepository.save(preferences);
    }
    return preferences;
  }

  async updateUserPreferences(userId: number, data: Partial<UserPreference>): Promise<UserPreference> {
    let preferences = await this.userPreferenceRepository.findOne({ where: { user_id: userId } });
    const beforeSnapshot = preferences ? JSON.parse(JSON.stringify(preferences)) : null;
    if (!preferences) {
      preferences = this.userPreferenceRepository.create({
        user_id: userId,
        ...data,
      });
    } else {
      Object.assign(preferences, data);
    }
    
    if (data.data_consent_given && !preferences.consent_date) {
      preferences.consent_date = new Date();
    }

    const saved = await this.userPreferenceRepository.save(preferences);

    if (beforeSnapshot) {
      await this.userPreferenceHistoryRepository.save(
        this.userPreferenceHistoryRepository.create({
          user_id: userId,
          snapshot: beforeSnapshot,
          source: 'preferences_update',
        }),
      );
    }

    return saved;
  }

  async getUserPreferenceHistory(userId: number) {
    return this.userPreferenceHistoryRepository.find({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
      take: 100,
    });
  }

  async getUserDisplayName(userId: number): Promise<string> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      return 'there';
    }

    const explicitName = String((user as User & { display_name?: string | null }).display_name || '').trim();
    if (explicitName) {
      return explicitName;
    }

    const emailPrefix = String(user.email || '').split('@')[0] || 'there';
    return emailPrefix
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  async exportUserData(userId: number): Promise<any> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const profile = await this.healthService.getHealthProfile(userId).catch(() => null);
    const goals = await this.healthService.getFitnessGoals(userId);
    const assessment = await this.healthService.getFitnessAssessment(userId);
    const dietaryPreferences = await this.healthService.getDietaryPreferences(userId).catch(() => []);
    const weightHistory = await this.analyticsService.getWeightHistory(userId);
    const aiInsights = await this.aiService.getUserInsights(userId).catch(() => []);

    return {
      export_date: new Date().toISOString(),
      user_id: user.id,
      account: {
        email: user.email,
        email_verified: user.email_verified,
        created_at: user.created_at,
        updated_at: user.updated_at,
      },
      health_profile: profile ? {
        age: profile.age,
        gender: profile.gender,
        height_cm: profile.height_cm,
        weight_kg: profile.weight_kg,
        occupation_type: profile.occupation_type,
        activity_level: profile.activity_level,
        created_at: profile.created_at,
        updated_at: profile.updated_at,
      } : null,
      fitness_goals: goals.map(goal => ({
        goal_type: goal.goal_type,
        target_weight_kg: goal.target_weight_kg,
        target_activity_level: goal.target_activity_level,
        created_at: goal.created_at,
      })),
      fitness_assessment: assessment ? {
        weekly_activity_days: assessment.weekly_activity_days,
        exercise_types: assessment.exercise_types,
        session_duration: assessment.session_duration,
        fitness_level: assessment.fitness_level,
        preferred_environment: assessment.preferred_environment,
        preferred_time: assessment.preferred_time,
        endurance_minutes: assessment.endurance_minutes,
        pushups_count: assessment.pushups_count,
        squats_count: assessment.squats_count,
        created_at: assessment.created_at,
      } : null,
      dietary_preferences: dietaryPreferences.map(pref => ({
        preferences: pref.preferences,
        restrictions: pref.restrictions,
        created_at: pref.created_at,
        updated_at: pref.updated_at,
      })),
      weight_history: weightHistory.map(snapshot => ({
        weight_kg: snapshot.weight_kg,
        bmi: snapshot.bmi,
        wellness_score: snapshot.wellness_score,
        activity_days: snapshot.activity_days,
        recorded_at: snapshot.recorded_at,
      })),
      ai_insights: aiInsights.map(insight => ({
        insight_type: insight.insight_type,
        content: insight.content,
        created_at: insight.created_at,
      })),
      preferences: await this.getUserPreferences(userId),
    };
  }
}
