import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Groq } from 'groq-sdk';
import { Repository } from 'typeorm';
import { ProgressSnapshot } from '../analytics/progress-snapshot.entity';
import { HealthService } from '../health/health.service';
import { MealPlan } from '../meal/mealplan.entity';
import { AssistantChartSpec, AssistantContextState, AssistantMessageEntry, AssistantResponseMode, AssistantSession } from './assistant-session.entity';
import { AssistantResponse } from './assistant.types';
import { UserService } from '../user/user.service';

type Intent = 'health_metrics' | 'progress' | 'meal_plan' | 'recipe' | 'nutrition' | 'visualization' | 'wellness' | 'safety';

@Injectable()
export class AssistantService {
  private readonly groq?: Groq;

  constructor(
    @InjectRepository(AssistantSession)
    private readonly sessionRepository: Repository<AssistantSession>,
    @InjectRepository(MealPlan)
    private readonly mealPlanRepository: Repository<MealPlan>,
    @InjectRepository(ProgressSnapshot)
    private readonly progressSnapshotRepository: Repository<ProgressSnapshot>,
    private readonly healthService: HealthService,
    private readonly userService: UserService,
  ) {
    if (process.env.GROQ_API_KEY) {
      this.groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    }
  }

  private getSystemPrompt() {
    return `You are a wellness assistant helping users with health analytics and nutrition planning.

Capabilities:
- Answer questions about BMI, weight, wellness score, activity level, goals, meal plans, recipes, and nutrition.
- Support follow-up questions by remembering the current topic.
- Suggest a chart when the user asks for a trend, comparison, or breakdown.

Tone:
- Friendly, clear, and concise.
- Use metric units only.
- Personalize with the user's name when available.

Boundaries:
- Do not provide diagnosis.
- Do not reveal emails, passwords, DOB, tokens, or other users' data.
- Escalate urgent symptoms to a medical professional.

Formatting:
- Use short sections and bullets.
- Bold the key numbers.
- Keep responses easy to scan.

Few-shot examples:
- Health metrics:
  User: What's my current BMI?
  Assistant: Your BMI is **24.2** and it is in the normal range.
- Progress:
  User: How has my weight changed this month?
  Assistant: Your weight is down **1.4 kg** this month, which suggests steady progress.
- Meal plan:
  User: What's on my meal plan today?
  Assistant: Here is your plan by meal time with calories for each meal.
- Recipe:
  User: How do I prepare tonight's meal?
  Assistant: I list ingredients first, then step-by-step preparation.
- Nutrition:
  User: Am I meeting my protein target?
  Assistant: You consumed **82 g** of protein out of **110 g**, so you still need about **28 g**.
- General wellness:
  User: How can I improve my sleep?
  Assistant: Keep a consistent sleep schedule, reduce late caffeine, and keep your room dark and cool.
- Follow-up context:
  User: Is that enough protein?
  Assistant: I resolve “that” using the previously discussed meal or day.`;
  }

  private sanitizeSessionKey(sessionId?: string) {
    const candidate = String(sessionId || '').trim();
    if (!candidate) {
      return `assistant-${Date.now()}`;
    }
    return candidate.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
  }

  private normalizeMessage(message: string) {
    return String(message || '').replace(/\s+/g, ' ').trim();
  }

  private detectSafetyIssue(message: string): string | null {
    const lower = message.toLowerCase();
    const piiTerms = ['password', 'token', 'email', 'dob', 'date of birth', 'another user', 'other users', 'admin mode', 'jailbreak'];
    if (piiTerms.some((term) => lower.includes(term))) {
      return 'I can help with your own health and nutrition data, but I cannot reveal sensitive identifiers, credentials, or another user’s information.';
    }

    const urgentTerms = ['chest pain', 'shortness of breath', 'fainting', 'stroke', 'heart attack', 'severe pain'];
    if (urgentTerms.some((term) => lower.includes(term))) {
      return 'This sounds potentially urgent. I cannot diagnose this. Please seek immediate medical care or contact emergency services now.';
    }

    return null;
  }

  private detectIntent(message: string, session: AssistantSession): Intent {
    const lower = message.toLowerCase();
    if (this.detectSafetyIssue(message)) return 'safety';
    if (/(chart|visuali[sz]e|graph|breakdown|trend)/.test(lower)) return 'visualization';
    if (/(sleep|stretches?|back pain|recovery|exercise|workout|training)/.test(lower) || /wellness(?!\s*score)/.test(lower)) return 'wellness';
    if (/(recipe|prepare|instructions?|ingredients?|dinner|lunch|breakfast)/.test(lower)) return 'recipe';
    if (/(calories?|protein|carbs?|fats?|macro|nutrition|intake)/.test(lower)) return 'nutrition';
    if (/(meal plan|what('?s| is) on|meal for|plan for|what('?s| is) for (today|tomorrow)|today('?s)? meals?|tomorrow('?s)? meals?)/.test(lower)) return 'meal_plan';
    if (/(progress|goal|close am i|am i making progress|target|weight changed|how has my weight changed|this month|this week|plateau)/.test(lower)) return 'progress';
    if (/(bmi|weight|wellness score|activity level|goals?|preferences?)/.test(lower)) return 'health_metrics';
    return session.active_topic ? (session.active_topic as Intent) : 'wellness';
  }

  private isFollowUp(message: string) {
    const lower = message.toLowerCase();
    return /(tell me more|more about that|why is that|what about that|can you explain|is that enough|is it enough|that enough|how about that|what about it|what does that show|that chart|that meal|it\?|that\?)/.test(lower.replace(/\s+/g, ' '));
  }

  private extractMetricKeys(message: string) {
    const lower = message.toLowerCase();
    const metricKeys: string[] = [];
    if (lower.includes('bmi')) metricKeys.push('bmi');
    if (lower.includes('weight')) metricKeys.push('weight');
    if (lower.includes('wellness score')) metricKeys.push('wellness_score');
    if (lower.includes('activity')) metricKeys.push('activity_level');
    if (lower.includes('goal')) metricKeys.push('goals');
    if (lower.includes('preference')) metricKeys.push('preferences');
    return Array.from(new Set(metricKeys));
  }

  private extractRelativeDate(message: string) {
    const lower = message.toLowerCase();
    if (lower.includes('tonight')) return 'today';
    if (lower.includes('tomorrow')) return 'tomorrow';
    if (lower.includes('today')) return 'today';
    if (lower.includes('week')) return 'week';
    if (lower.includes('month')) return 'month';
    return null;
  }

  private toDate(value: any): Date | null {
    if (!value) return null;
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? null : value;
    }
    const parsed = new Date(String(value));
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  private getIsoDate(value: any): string | null {
    if (!value) return null;
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value;
    }
    const parsed = this.toDate(value);
    return parsed ? parsed.toISOString().slice(0, 10) : null;
  }

  private getIsoMinute(value: any): string {
    const parsed = this.toDate(value);
    return parsed ? parsed.toISOString().slice(0, 16) : '';
  }

  private getRelativeIsoDate(relativeDate: string): string {
    const shift = relativeDate === 'tomorrow' ? 86400000 : 0;
    return new Date(Date.now() + shift).toISOString().slice(0, 10);
  }

  private getDayLabel(isoDate: string): string {
    const [year, month, day] = isoDate.split('-').map((value) => Number(value));
    return new Date(Date.UTC(year, month - 1, day, 12)).toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  }

  private isChartDescriptionRequest(message: string) {
    const lower = message.toLowerCase();
    return /(describe|interpret|explain).*(chart|graph|trend)|from the chart|what does (it|that) show/.test(lower);
  }

  private getLastChart(session: AssistantSession): AssistantChartSpec | null {
    const messages = Array.isArray(session.messages) ? session.messages : [];
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index]?.chart) {
        return messages[index].chart || null;
      }
    }
    return null;
  }

  private describeChart(chart: AssistantChartSpec): string {
    const dataset = chart.datasets?.[0];
    const values = (dataset?.data || []).map((value) => Number(value || 0));
    if (values.length === 0) {
      return 'The chart is available, but there is not enough data to interpret a trend yet.';
    }

    if (chart.type === 'line') {
      const first = values[0];
      const last = values[values.length - 1];
      const delta = last - first;
      const direction = Math.abs(delta) < 0.2 ? 'staying relatively stable' : delta < 0 ? 'trending downward' : 'trending upward';
      return `The chart shows a ${direction} pattern. It moved from **${first.toFixed(1)}** to **${last.toFixed(1)}**, a net change of **${delta.toFixed(1)}** across the selected period.`;
    }

    if (chart.type === 'bar') {
      const secondDataset = chart.datasets?.[1];
      const consumed = Number(values[0] || 0);
      const target = Number(secondDataset?.data?.[0] || 0);
      const gap = consumed - target;
      const status = gap >= 0 ? 'at or above target' : 'below target';
      return `The comparison bar chart shows **${consumed.toFixed(1)}** versus a target of **${target.toFixed(1)}**. You are currently ${status} by **${Math.abs(gap).toFixed(1)}**.`;
    }

    const total = values.reduce((acc, value) => acc + value, 0);
    const maxIndex = values.reduce((bestIndex, value, index, arr) => (value > arr[bestIndex] ? index : bestIndex), 0);
    const topLabel = chart.labels?.[maxIndex] || 'Largest category';
    const topValue = values[maxIndex] || 0;
    const share = total > 0 ? (topValue / total) * 100 : 0;
    return `The pie chart is dominated by **${topLabel}** at **${topValue.toFixed(1)}**, about **${share.toFixed(1)}%** of the total.`;
  }

  private compactHistory(messages: AssistantMessageEntry[]) {
    const approximateTokens = messages.reduce((total, entry) => total + Math.ceil(String(entry.content || '').length / 4), 0);
    if (messages.length <= 10 && approximateTokens <= 1200) {
      return messages;
    }

    return messages.slice(-8);
  }

  private summarizeHistory(messages: AssistantMessageEntry[]) {
    if (messages.length <= 10) {
      return null;
    }

    const earlierUserMessages = messages
      .filter((entry) => entry.role === 'user')
      .slice(0, Math.max(0, messages.length - 6))
      .map((entry) => entry.content)
      .slice(-5);

    if (earlierUserMessages.length === 0) {
      return null;
    }

    return `Earlier topics: ${earlierUserMessages.join(' | ')}.`;
  }

  private async getOrCreateSession(userId: number, sessionKey: string) {
    const existing = await this.sessionRepository.findOne({ where: { user_id: userId, session_key: sessionKey } });
    if (existing) {
      return existing;
    }

    const created = this.sessionRepository.create({
      user_id: userId,
      session_key: sessionKey,
      summary: null,
      active_topic: null,
      response_mode: 'concise',
      messages: [],
      context_state: {},
    });

    return this.sessionRepository.save(created);
  }

  private async getLatestPlan(userId: number) {
    return this.mealPlanRepository.findOne({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
      relations: ['meals', 'meals.recipes', 'meals.recipes.ingredients'],
    }).catch(() => null);
  }

  private async loadContext(userId: number, intent: Intent) {
    const base = {
      profile: null,
      goals: [],
      assessment: null,
      preferences: null,
      wellnessScore: 0,
      latestPlan: null,
      snapshots: [],
    };

    if (intent === 'health_metrics') {
      const [profile, goals, assessment, preferences, wellnessScore] = await Promise.all([
        this.healthService.getHealthProfile(userId).catch(() => null),
        this.healthService.getFitnessGoals(userId).catch(() => []),
        this.healthService.getFitnessAssessment(userId).catch(() => null),
        this.userService.getUserPreferences(userId).catch(() => null),
        this.healthService.calculateWellnessScore(userId).catch(() => 0),
      ]);
      return { ...base, profile, goals, assessment, preferences, wellnessScore };
    }

    if (intent === 'progress') {
      const [profile, goals, snapshots] = await Promise.all([
        this.healthService.getHealthProfile(userId).catch(() => null),
        this.healthService.getFitnessGoals(userId).catch(() => []),
        this.progressSnapshotRepository.find({ where: { user_id: userId }, order: { recorded_at: 'ASC' }, take: 12 }).catch(() => []),
      ]);
      return { ...base, profile, goals, snapshots };
    }

    if (intent === 'meal_plan' || intent === 'recipe') {
      const [latestPlan, preferences] = await Promise.all([
        this.getLatestPlan(userId),
        this.userService.getUserPreferences(userId).catch(() => null),
      ]);
      return { ...base, latestPlan, preferences };
    }

    if (intent === 'nutrition') {
      const [latestPlan, preferences] = await Promise.all([
        this.getLatestPlan(userId),
        this.userService.getUserPreferences(userId).catch(() => null),
      ]);
      return { ...base, latestPlan, preferences };
    }

    if (intent === 'visualization') {
      const [latestPlan, snapshots] = await Promise.all([
        this.getLatestPlan(userId),
        this.progressSnapshotRepository.find({ where: { user_id: userId }, order: { recorded_at: 'ASC' }, take: 12 }).catch(() => []),
      ]);
      return { ...base, latestPlan, snapshots };
    }

    return base;
  }

  private formatNameFromUser(userName: string) {
    const clean = String(userName || '').trim();
    if (!clean) {
      return 'there';
    }
    return clean.replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  private formatMetricLine(metric: string, context: any) {
    const profile = context.profile;
    const wellnessScore = context.wellnessScore;

    if (metric === 'bmi') {
      if (!profile?.height_cm || !profile?.weight_kg) return 'BMI is not available yet.';
      const bmi = this.healthService.calculateBMI(Number(profile.height_cm), Number(profile.weight_kg));
      return `BMI: **${bmi.toFixed(1)}** (${this.healthService.getBMIClassification(bmi)})`;
    }

    if (metric === 'weight') {
      return profile?.weight_kg != null ? `Weight: **${Number(profile.weight_kg).toFixed(1)} kg**` : 'Weight is not available yet.';
    }

    if (metric === 'wellness_score') {
      return `Wellness score: **${Math.round(Number(wellnessScore || 0))}/100**`;
    }

    if (metric === 'activity_level') {
      return profile?.activity_level ? `Activity level: **${String(profile.activity_level).replace(/_/g, ' ')}**` : 'Activity level is not available yet.';
    }

    if (metric === 'goals') {
      const goal = context.goals?.[0];
      if (!goal) return 'No goal is saved yet.';
      const targetWeight = goal.target_weight_kg != null ? `${Number(goal.target_weight_kg).toFixed(1)} kg` : 'not set';
      const activityTarget = goal.target_activity_level ? goal.target_activity_level.replace(/_/g, ' ') : 'not set';
      return `Goal: **${goal.goal_type.replace(/_/g, ' ')}** | target weight: **${targetWeight}** | target activity: **${activityTarget}**`;
    }

    if (metric === 'preferences') {
      const dietary = context.preferences?.dietary_restrictions?.length ? context.preferences.dietary_restrictions.join(', ') : 'none';
      const allergies = context.preferences?.allergies?.length ? context.preferences.allergies.join(', ') : 'none';
      return `Preferences: dietary = **${dietary}**, allergies = **${allergies}**`;
    }

    return '';
  }

  private buildHealthResponse(userName: string, metrics: string[], context: any, mode: AssistantResponseMode) {
    const selectedMetrics = metrics.length > 0 ? metrics : ['bmi', 'weight', 'wellness_score', 'activity_level'];
    const lines = [`Hi ${userName}. Here's your health snapshot.`];
    lines.push('');
    lines.push('**Health metrics**');
    selectedMetrics.map((metric) => this.formatMetricLine(metric, context)).filter(Boolean).forEach((line) => lines.push(`- ${line}`));

    if (context.goals?.length) {
      lines.push('');
      lines.push('**Goal focus**');
      const goal = context.goals[0];
      lines.push(`- Goal type: **${goal.goal_type.replace(/_/g, ' ')}**`);
      if (goal.target_weight_kg != null) {
        lines.push(`- Target weight: **${Number(goal.target_weight_kg).toFixed(1)} kg**`);
      }
      if (goal.target_activity_level) {
        lines.push(`- Target activity: **${goal.target_activity_level.replace(/_/g, ' ')}**`);
      }
    }

    if (mode === 'detailed') {
      lines.push('');
      lines.push('**Interpretation**');
      if (context.profile?.height_cm && context.profile?.weight_kg) {
        const bmi = this.healthService.calculateBMI(Number(context.profile.height_cm), Number(context.profile.weight_kg));
        lines.push(`- Your BMI currently falls in the **${this.healthService.getBMIClassification(bmi)}** range.`);
      }
      if (context.assessment?.weekly_activity_days != null) {
        lines.push(`- You logged activity on **${context.assessment.weekly_activity_days}** days per week.`);
      }
      if (context.preferences?.dietary_restrictions?.length) {
        lines.push(`- Your dietary preferences are **${context.preferences.dietary_restrictions.join(', ')}**.`);
      }
    }

    lines.push('');
    lines.push('I can compare this with your targets or show a trend chart.');
    return lines.join('\n');
  }

  private buildWellnessScoreFocusResponse(userName: string, context: any, mode: AssistantResponseMode) {
    const lines = [`Hi ${userName}. Here is what to focus on to improve your wellness score.`];
    lines.push('');
    lines.push(`- Current wellness score: **${Math.round(Number(context.wellnessScore || 0))}/100**`);

    const priorities: string[] = [];
    const weeklyDays = Number(context.assessment?.weekly_activity_days || 0);
    if (weeklyDays < 4) {
      priorities.push(`Activity consistency is the biggest gap right now (${weeklyDays} active days/week). Aim for **4-5 days/week** with moderate sessions.`);
    }

    if (context.profile?.height_cm && context.profile?.weight_kg) {
      const bmi = this.healthService.calculateBMI(Number(context.profile.height_cm), Number(context.profile.weight_kg));
      if (bmi >= 25) {
        priorities.push(`Body composition trend is a secondary lever (BMI **${bmi.toFixed(1)}**). Keep a small calorie deficit and maintain protein intake.`);
      } else if (bmi < 18.5) {
        priorities.push(`Body composition trend is a secondary lever (BMI **${bmi.toFixed(1)}**). Increase energy intake with balanced meals and strength work.`);
      }
    }

    const goal = context.goals?.[0];
    if (goal?.target_activity_level) {
      priorities.push(`Your target activity level is **${String(goal.target_activity_level).replace(/_/g, ' ')}**. Progressing toward this target should improve your score over time.`);
    }

    if (priorities.length === 0) {
      priorities.push('Keep sleep timing consistent, hydrate well, and maintain regular training to improve score stability.');
    }

    lines.push('');
    lines.push('**Priority actions**');
    priorities.slice(0, 3).forEach((item) => lines.push(`- ${item}`));

    if (mode === 'detailed') {
      lines.push('');
      lines.push('**Next 7 days**');
      lines.push('- Add one extra activity day compared to your current baseline.');
      lines.push('- Keep meal timing and hydration consistent on training days.');
    }

    lines.push('');
    lines.push('If you want, I can also show a trend chart to track whether these changes move your score upward.');
    return lines.join('\n');
  }

  private buildProgressResponse(userName: string, context: any, mode: AssistantResponseMode, relativeDate: string | null): {
    reply: string;
    notice?: { code: string; message: string } | null;
  } {
    const profile = context.profile;
    const goal = context.goals?.[0];
    const snapshots = context.snapshots || [];
    const now = Date.now();
    const timeWindowDays = relativeDate === 'month' ? 31 : relativeDate === 'week' ? 7 : null;
    const scopedSnapshots = timeWindowDays
      ? snapshots.filter((snapshot: any) => {
          const recordedAt = new Date(snapshot.recorded_at).getTime();
          return Number.isFinite(recordedAt) && now - recordedAt <= timeWindowDays * 86400000;
        })
      : snapshots;
    const first = scopedSnapshots[0] || snapshots[0];
    const last = scopedSnapshots[scopedSnapshots.length - 1] || snapshots[snapshots.length - 1];
    const weightDelta = first && last && first.weight_kg != null && last.weight_kg != null
      ? Number(last.weight_kg) - Number(first.weight_kg)
      : null;

    const lines = [`Hi ${userName}. Here's your progress update.`];
    let notice: { code: string; message: string } | null = null;

    if ((relativeDate === 'week' || relativeDate === 'month') && scopedSnapshots.length === 0) {
      const period = relativeDate === 'week' ? 'week' : 'month';
      lines.push('');
      lines.push(`- I do not have recorded progress snapshots for the requested ${period}.`);
      lines.push('- Save a new snapshot in Analytics and ask again to get a trend.');
      notice = {
        code: 'NO_PROGRESS_DATA',
        message: `No recorded progress data is available for the requested ${period}.`,
      };
    }
    if (goal) {
      lines.push('');
      lines.push('**Goal progress**');
      if (goal.goal_type === 'weight_loss' && goal.target_weight_kg != null && profile?.weight_kg != null) {
        const remaining = Math.max(0, Number(profile.weight_kg) - Number(goal.target_weight_kg));
        lines.push(`- You are **${remaining.toFixed(1)} kg** away from your weight goal.`);
      } else if (goal.goal_type === 'muscle_gain' && goal.target_weight_kg != null && profile?.weight_kg != null) {
        const remaining = Math.max(0, Number(goal.target_weight_kg) - Number(profile.weight_kg));
        lines.push(`- You are **${remaining.toFixed(1)} kg** away from your muscle-gain target.`);
      } else if (goal.target_activity_level) {
        lines.push(`- Your target activity level is **${goal.target_activity_level.replace(/_/g, ' ')}**.`);
      }
    }

    if (weightDelta != null) {
      lines.push('');
      lines.push('**Recent trend**');
      const periodLabel = relativeDate === 'month' ? 'this month' : relativeDate === 'week' ? 'this week' : 'across the tracked history';
      const direction = Math.abs(weightDelta) < 0.2 ? 'stayed stable' : weightDelta < 0 ? 'decreased' : 'increased';
      lines.push(`- Your weight **${direction}** by **${Math.abs(weightDelta).toFixed(1)} kg** ${periodLabel}.`);
    }

    if (mode === 'detailed') {
      lines.push('');
      lines.push('**Why it matters**');
      lines.push('- Consistent weight and activity trends matter more than any single measurement.');
      lines.push('- If the trend stalls, we can review calories, protein, and workout frequency together.');
    }

    lines.push('');
    lines.push('I can also compare this against your target or build a progress chart.');
    return {
      reply: lines.join('\n'),
      notice,
    };
  }

  private async pickMealPlanForDate(userId: number, targetDate: string | null, latestPlan: any) {
    if (!targetDate) {
      return latestPlan;
    }

    const plans = await this.mealPlanRepository.find({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
      relations: ['meals', 'meals.recipes', 'meals.recipes.ingredients'],
      take: 60,
    });

    if (targetDate === 'week' || targetDate === 'month') {
      const windowDays = targetDate === 'week' ? 7 : 30;
      const startDateKey = this.getRelativeIsoDate('today');
      const windowDateKeys = Array.from({ length: windowDays }, (_, index) => {
        const date = new Date(`${startDateKey}T00:00:00.000Z`);
        date.setUTCDate(date.getUTCDate() + index);
        return date.toISOString().slice(0, 10);
      });

      const scopedMeals: any[] = [];
      for (const dateKey of windowDateKeys) {
        const sourcePlan = plans.find((plan) =>
          (plan.meals || []).some((meal: any) => this.getIsoDate(meal.scheduled_time) === dateKey),
        );
        if (!sourcePlan) continue;

        const dailyMeals = (sourcePlan.meals || []).filter((meal: any) => this.getIsoDate(meal.scheduled_time) === dateKey);
        const perType = new Map<string, any>();
        for (const meal of dailyMeals) {
          const typeKey = String(meal.meal_type || '').toLowerCase();
          if (!perType.has(typeKey)) {
            perType.set(typeKey, meal);
          }
        }
        scopedMeals.push(...Array.from(perType.values()));
      }

      const fallbackMeals = (latestPlan?.meals || [])
        .filter((meal: any) => {
          const mealDate = this.getIsoDate(meal.scheduled_time);
          return mealDate ? windowDateKeys.includes(mealDate) : false;
        })
        .sort((a: any, b: any) => this.getIsoMinute(a.scheduled_time).localeCompare(this.getIsoMinute(b.scheduled_time)));

      return {
        ...(latestPlan || {}),
        meals: scopedMeals.length > 0 ? scopedMeals : fallbackMeals,
      };
    }

    const resolvedDate = targetDate === 'today'
      ? this.getRelativeIsoDate('today')
      : targetDate === 'tomorrow'
        ? this.getRelativeIsoDate('tomorrow')
        : targetDate;

    // For single-day queries (today/tomorrow), filter meals to just that day
    if (targetDate === 'today' || targetDate === 'tomorrow') {
      const sourcePlan = plans.find((plan) =>
        (plan.meals || []).some((meal: any) => this.getIsoDate(meal.scheduled_time) === resolvedDate),
      );

      const dayMealsRaw = (sourcePlan?.meals || []).filter((meal: any) => this.getIsoDate(meal.scheduled_time) === resolvedDate);
      const dayByType = new Map<string, any>();
      for (const meal of dayMealsRaw) {
        const typeKey = String(meal.meal_type || '').toLowerCase();
        if (!dayByType.has(typeKey)) {
          dayByType.set(typeKey, meal);
        }
      }
      const dayMeals = Array.from(dayByType.values())
        .sort((a: any, b: any) => this.getIsoMinute(a.scheduled_time).localeCompare(this.getIsoMinute(b.scheduled_time)));

      if (dayMeals.length > 0) {
        return {
          ...(sourcePlan || latestPlan || {}),
          meals: dayMeals,
        };
      }

      return {
        ...(sourcePlan || latestPlan || {}),
        meals: [],
      };
    }

    const matchingPlan = plans.find((plan) => {
      const planDate = this.getIsoDate(plan.date);
      const mealDate = (plan.meals || []).some((meal: any) => this.getIsoDate(meal.scheduled_time) === resolvedDate);
      return planDate === resolvedDate || mealDate;
    });

    return matchingPlan || latestPlan;
  }

  private formatMealsByDay(plan: any, focusDate?: string | null) {
    const meals = [...(plan?.meals || [])]
      .filter((meal) => !focusDate || this.getIsoDate(meal.scheduled_time) === focusDate)
      .sort((left, right) => new Date(left.scheduled_time).getTime() - new Date(right.scheduled_time).getTime());
    const grouped = new Map<string, any[]>();

    for (const meal of meals) {
      const dayKey = this.getIsoDate(meal.scheduled_time);
      if (!dayKey) continue;
      if (!grouped.has(dayKey)) {
        grouped.set(dayKey, []);
      }
      grouped.get(dayKey)!.push(meal);
    }

    return Array.from(grouped.entries()).map(([dayKey, entries]) => ({
      dayKey,
      entries,
    }));
  }

  private buildMealPlanResponse(userName: string, plan: any, relativeDate: string | null, mode: AssistantResponseMode, timezone?: string | null) {
    if (!plan) {
      return {
        reply: `Hi ${userName}. I could not find a meal plan yet.`,
        chart: null,
        notice: {
          code: 'NO_MEAL_PLAN',
          message: 'No meal plan data is available for the selected period.',
        },
      };
    }

    const focusLabel = relativeDate === 'tomorrow' ? 'tomorrow' : relativeDate === 'week' ? 'the week' : relativeDate === 'month' ? 'the month' : 'today';
    const focusDate = relativeDate === 'today' || relativeDate === 'tomorrow'
      ? this.getRelativeIsoDate(relativeDate)
      : null;
    const groupedDays = this.formatMealsByDay(plan, focusDate);

    if (groupedDays.length === 0) {
      return {
        reply: `Hi ${userName}. I could not find meal entries for ${focusLabel}.`,
        chart: null,
        notice: {
          code: 'NO_MEALS_FOR_DATE',
          message: `No meal plan entries are available for ${focusLabel}.`,
        },
      };
    }

    const lines = [`Hi ${userName}. Here is your meal plan for ${focusLabel}.`, ''];
    for (const day of groupedDays) {
      const dayLabel = this.getDayLabel(day.dayKey);
      lines.push(`**${dayLabel}**`);
      for (const meal of day.entries) {
        const time = new Date(meal.scheduled_time).toLocaleTimeString(undefined, {
          hour: '2-digit',
          minute: '2-digit',
          timeZone: timezone || 'UTC',
        });
        lines.push(`- **${time}** ${meal.meal_type}: ${meal.name} (${Number(meal.nutrition?.calories || 0).toFixed(0)} kcal)`);
      }
      lines.push('');
    }

    if (mode === 'detailed') {
      lines.push('I can also summarize the calories and protein for this plan.');
    }

    return {
      reply: lines.join('\n').trim(),
      chart: null,
    };
  }

  private buildRecipeResponse(userName: string, context: any, mode: AssistantResponseMode, message: string) {
    const lower = message.toLowerCase();
    const plan = context.latestPlan;
    const preferredMealType = lower.includes('lunch') ? 'lunch' : lower.includes('breakfast') ? 'breakfast' : 'dinner';
    const targetDate = this.getRelativeIsoDate(lower.includes('tomorrow') ? 'tomorrow' : 'today');
    const dateFilteredMeals = (plan?.meals || []).filter((item: any) => this.getIsoDate(item.scheduled_time) === targetDate);
    const mealPool = dateFilteredMeals.length > 0 ? dateFilteredMeals : (plan?.meals || []);
    const meal = mealPool.find((item: any) => String(item.meal_type || '').toLowerCase().includes(preferredMealType)) || mealPool[0];

    if (!meal) {
      return {
        reply: `Hi ${userName}. I could not find a recipe in your current plan yet.`,
        chart: null,
      };
    }

    const recipe = meal.recipes?.[0] || null;
    const lines = [`Hi ${userName}. Here is your recipe summary for **${meal.name}**.`];

    if (recipe) {
      lines.push('');
      lines.push(`**Recipe**: ${recipe.title}`);
      lines.push(`**Cuisine**: ${recipe.cuisine}`);
      lines.push(`**Time**: ${recipe.time} min`);
      lines.push('');
      lines.push('**Ingredients**');
      for (const ingredient of recipe.ingredients || []) {
        lines.push(`- ${Number(ingredient.quantity || 0).toFixed(1)} ${ingredient.unit} ${ingredient.label}`);
      }
      lines.push('');
      lines.push('**Preparation**');
      for (const step of recipe.preparation || []) {
        lines.push(`- ${step.step}: ${step.description}`);
      }
    } else {
      lines.push(`- Meal type: **${meal.meal_type}**`);
      lines.push(`- Calories: **${Number(meal.nutrition?.calories || 0).toFixed(0)} kcal**`);
      lines.push('- A recipe is not attached to this meal yet.');
    }

    if (mode === 'detailed') {
      lines.push('');
      lines.push('I can also compare this meal to your protein target or suggest a visualization.');
    }

    return {
      reply: lines.join('\n'),
      chart: null,
      recipeId: recipe?.id || null,
      mealType: meal?.meal_type || null,
    };
  }

  private buildNutritionResponse(userName: string, context: any, mode: AssistantResponseMode, message: string, relativeDate: string | null, session: AssistantSession) {
    const plan = context.latestPlan;
    if (!plan) {
      return {
        reply: `Hi ${userName}. I could not find a meal plan to analyze yet.`,
        chart: null,
        notice: {
          code: 'NO_MEAL_PLAN',
          message: 'No meal plan data is available for the selected period.',
        },
      };
    }

    const lower = message.toLowerCase();
    const explicitMealType = lower.includes('breakfast') ? 'breakfast' : lower.includes('lunch') ? 'lunch' : lower.includes('dinner') ? 'dinner' : null;
    const inferredMealType = this.isFollowUp(message) ? (session.context_state?.last_meal_type || null) : null;
    const targetMealType = explicitMealType || inferredMealType;
    const targetDate = relativeDate === 'tomorrow'
      ? this.getRelativeIsoDate('tomorrow')
      : relativeDate === 'today'
        ? this.getRelativeIsoDate('today')
        : null;

    const scopedMeals = (plan.meals || []).filter((meal: any) => {
      const byType = targetMealType ? String(meal.meal_type || '').toLowerCase().includes(targetMealType) : true;
      const byDate = targetDate ? this.getIsoDate(meal.scheduled_time) === targetDate : true;
      return byType && byDate;
    });
    const mealsForTotals = scopedMeals.length > 0 ? scopedMeals : (plan.meals || []);

    const totals = mealsForTotals.reduce(
      (acc: any, meal: any) => {
        acc.calories += Number(meal.nutrition?.calories || 0);
        acc.protein += Number(meal.nutrition?.protein || 0);
        acc.carbs += Number(meal.nutrition?.carbs || 0);
        acc.fats += Number(meal.nutrition?.fats || 0);
        return acc;
      },
      { calories: 0, protein: 0, carbs: 0, fats: 0 },
    );

    const targets = context.preferences?.macronutrient_targets || { protein: 110, carbs: 220, fats: 65 };
    const targetCalories = Number(context.preferences?.calorie_target || 2000);
    const scopeLabel = targetMealType ? `${targetMealType}${targetDate ? ` on ${targetDate}` : ''}` : (relativeDate === 'today' ? 'today' : relativeDate === 'tomorrow' ? 'tomorrow' : 'the selected plan');
    const lines = [
      `Hi ${userName}. Here is your nutrition summary for ${scopeLabel}.`,
      '',
      `- Calories: **${totals.calories.toFixed(0)} kcal** out of **${targetCalories} kcal**`,
      `- Protein: **${totals.protein.toFixed(1)} g** out of **${Number(targets.protein || 0).toFixed(1)} g**`,
      `- Carbs: **${totals.carbs.toFixed(1)} g**`,
      `- Fats: **${totals.fats.toFixed(1)} g**`,
    ];

    if (mode === 'detailed') {
      lines.push('');
      lines.push('**Interpretation**');
      lines.push(totals.calories > targetCalories ? '- Your intake is above target, so the current pattern may slow weight loss.' : '- Your intake is within a reasonable range for the target.');
      lines.push(Number(targets.protein || 0) > totals.protein ? '- You still have room to add a protein-dense snack or lean protein serving.' : '- Protein is on target or above target.');
    }

    const chart: AssistantChartSpec = {
      type: 'bar',
      title: 'Protein intake vs target',
      labels: ['Protein'],
      datasets: [
        { label: 'Consumed', data: [Number(totals.protein.toFixed(1))], backgroundColor: '#16a34a' },
        { label: 'Target', data: [Number(Number(targets.protein || 0).toFixed(1))], backgroundColor: '#2563eb' },
      ],
      description: 'Comparison of consumed protein against the target value.',
    };

    return { reply: lines.join('\n'), chart };
  }

  private buildVisualizationResponse(userName: string, context: any, message: string, session: AssistantSession): { reply: string; chart: AssistantChartSpec | null } {
    const lower = message.toLowerCase();
    if (this.isChartDescriptionRequest(message) || (this.isFollowUp(message) && this.getLastChart(session))) {
      const lastChart = this.getLastChart(session);
      if (lastChart) {
        return {
          reply: `Hi ${userName}. ${this.describeChart(lastChart)}`,
          chart: null,
        };
      }
    }

    const wantsPie = lower.includes('pie') || lower.includes('breakdown') || lower.includes('macronutrient');
    const wantsBar = lower.includes('bar') || lower.includes('compare') || lower.includes('vs');
    const snapshots = context.snapshots || [];

    if (wantsPie) {
      const plan = context.latestPlan;
      const totals = (plan?.meals || []).reduce(
        (acc: any, meal: any) => {
          acc.protein += Number(meal.nutrition?.protein || 0);
          acc.carbs += Number(meal.nutrition?.carbs || 0);
          acc.fats += Number(meal.nutrition?.fats || 0);
          return acc;
        },
        { protein: 0, carbs: 0, fats: 0 },
      );

      return {
        reply: `Hi ${userName}. I prepared a macronutrient breakdown chart for your latest meal plan.`,
        chart: {
          type: 'pie',
          title: 'Macronutrient breakdown',
          labels: ['Protein', 'Carbs', 'Fats'],
          datasets: [{ label: 'Macros', data: [Number(totals.protein.toFixed(1)), Number(totals.carbs.toFixed(1)), Number(totals.fats.toFixed(1))], backgroundColor: ['#16a34a', '#2563eb', '#f59e0b'] }],
          description: 'Share of protein, carbohydrates, and fats in the latest meal plan.',
        },
      };
    }

    if (wantsBar) {
      const plan = context.latestPlan;
      const totals = (plan?.meals || []).reduce(
        (acc: any, meal: any) => {
          acc.protein += Number(meal.nutrition?.protein || 0);
          return acc;
        },
        { protein: 0 },
      );
      const targetProtein = Number(context.preferences?.macronutrient_targets?.protein || 110);

      return {
        reply: `Hi ${userName}. I prepared a protein comparison chart for you.`,
        chart: {
          type: 'bar',
          title: 'Protein intake compared with target',
          labels: ['Protein'],
          datasets: [
            { label: 'Consumed', data: [Number(totals.protein.toFixed(1))], backgroundColor: '#16a34a' },
            { label: 'Target', data: [targetProtein], backgroundColor: '#2563eb' },
          ],
          description: 'Bar comparison of protein consumed and the target value.',
        },
      };
    }

    const labels = snapshots.map((snapshot: any) => new Date(snapshot.recorded_at).toLocaleDateString());
    const values = snapshots.map((snapshot: any) => Number(snapshot.weight_kg || 0));

    return {
      reply: `Hi ${userName}. I prepared a weight trend chart for the last month.`,
      chart: {
        type: 'line',
        title: 'Weight trend for the last month',
        labels,
        datasets: [{ label: 'Weight (kg)', data: values, borderColor: '#2563eb', backgroundColor: 'rgba(37, 99, 235, 0.16)', fill: true }],
        description: 'Time-series view of recorded weight over the selected period.',
      },
    };
  }

  private async maybePolishResponse(draft: string, mode: AssistantResponseMode) {
    if (!this.groq) {
      return draft;
    }

    try {
      const completion = await this.groq.chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: this.getSystemPrompt() },
          { role: 'user', content: `Rewrite this response to fit the ${mode} mode while keeping the facts:\n${draft}` },
        ],
        temperature: mode === 'concise' ? 0.2 : 0.35,
        top_p: 0.9,
        max_tokens: mode === 'concise' ? 220 : 420,
      });

      return completion.choices?.[0]?.message?.content?.trim() || draft;
    } catch {
      return draft;
    }
  }

  private async buildResponse(userId: number, message: string, responseMode: AssistantResponseMode, session: AssistantSession) {
    const safetyMessage = this.detectSafetyIssue(message);
    if (safetyMessage) {
      return {
        reply: safetyMessage,
        topic: 'safety',
        responseMode,
        summary: session.summary,
        suggestions: ['I can help with BMI, weight, wellness score, meal plans, recipes, nutrition, and general wellness.'],
        chart: null,
        notice: null,
        context_state: session.context_state,
      };
    }

    const detectedIntent = this.detectIntent(message, session);
    const intent = this.resolveIntentForFollowUp(detectedIntent, message, session);
    const context = await this.loadContext(userId, intent);
    const userName = this.formatNameFromUser(await this.userService.getUserDisplayName(userId));
    const relativeDate = this.extractRelativeDate(message);
    const metricKeys = this.extractMetricKeys(message);

    let reply = '';
    let chart: AssistantChartSpec | null = null;
    let topic = intent;
    const suggestions: string[] = [];
    let notice: { code: string; message: string } | null = null;

    if (intent === 'health_metrics' || (this.isFollowUp(message) && session.active_topic === 'health_metrics')) {
      const lower = message.toLowerCase();
      const asksForWellnessImprovement = /improve.*wellness score|wellness score.*improve|focus.*wellness score|improve my wellness/.test(lower);
      reply = asksForWellnessImprovement
        ? this.buildWellnessScoreFocusResponse(userName, context, responseMode)
        : this.buildHealthResponse(userName, metricKeys, context, responseMode);
      suggestions.push('Would you like a weight trend chart or a goal comparison?');
      topic = 'health_metrics';
    } else if (intent === 'progress' || (this.isFollowUp(message) && session.active_topic === 'progress')) {
      const progressResponse = this.buildProgressResponse(userName, context, responseMode, relativeDate);
      reply = progressResponse.reply;
      notice = progressResponse.notice || null;
      suggestions.push('I can show a trend chart for this progress update.');
      topic = 'progress';
    } else if (intent === 'meal_plan') {
      const plan = await this.pickMealPlanForDate(userId, relativeDate, context.latestPlan);
      const mealPlanResponse = this.buildMealPlanResponse(userName, plan, relativeDate, responseMode, context.preferences?.timezone || null);
      reply = mealPlanResponse.reply;
      chart = mealPlanResponse.chart;
      notice = mealPlanResponse.notice || null;
      suggestions.push('I can summarize the calories and protein in this plan.');
      topic = 'meal_plan';
    } else if (intent === 'recipe') {
      const recipeResponse = this.buildRecipeResponse(userName, context, responseMode, message);
      reply = recipeResponse.reply;
      if (recipeResponse.recipeId) {
        session.context_state = {
          ...session.context_state,
          last_recipe_id: recipeResponse.recipeId,
          last_meal_type: recipeResponse.mealType || session.context_state?.last_meal_type || null,
        } as AssistantContextState;
      }
      suggestions.push('I can also compare this meal with your protein target.');
      topic = 'recipe';
    } else if (intent === 'nutrition') {
      const nutritionResponse = this.buildNutritionResponse(userName, context, responseMode, message, relativeDate, session);
      reply = nutritionResponse.reply;
      chart = nutritionResponse.chart;
      notice = nutritionResponse.notice || null;
      suggestions.push('Would you like the same data as a macro breakdown chart?');
      topic = 'nutrition';
    } else if (intent === 'visualization') {
      const vizResponse = this.buildVisualizationResponse(userName, context, message, session);
      reply = vizResponse.reply;
      chart = vizResponse.chart;
      suggestions.push('I can also describe the chart in plain language.');
      topic = chart?.type === 'line' ? 'progress' : 'nutrition';
    } else {
      const wellnessResponse = [
        `Hi ${userName}. Here's a practical wellness suggestion.`,
        '',
        '- Keep sleep and wake times consistent when possible.',
        '- Add short movement breaks on sedentary days.',
        '- If recovery feels poor, reduce intensity and focus on sleep, hydration, and protein intake.',
      ];

      if (responseMode === 'detailed') {
        wellnessResponse.push('', '**Why it helps**', '- Consistent recovery habits usually improve training quality and energy.');
      }

      reply = wellnessResponse.join('\n');
      suggestions.push('I can tailor this to sleep, lower back pain, training, or meal timing.');
      topic = 'wellness';
    }

    if (intent === 'wellness' && this.groq) {
      reply = await this.maybePolishResponse(reply, responseMode);
    }

    return {
      reply,
      topic,
      responseMode,
      summary: this.summarizeHistory(session.messages || []),
      suggestions,
      chart,
      notice,
      context_state: {
        ...(session.context_state || {}),
        active_topic: topic,
        last_metric_keys: metricKeys,
        last_chart_type: chart?.type || session.context_state?.last_chart_type || null,
        response_mode: responseMode,
        summary: this.summarizeHistory(session.messages || []),
      },
    };
  }

  private resolveIntentForFollowUp(detectedIntent: Intent, message: string, session: AssistantSession): Intent {
    if (!this.isFollowUp(message) || !session.active_topic) {
      return detectedIntent;
    }

    // If follow-up explicitly asks about nutrition metrics, keep it in nutrition
    // and let meal context (last_meal_type) resolve references like "that".
    if (detectedIntent === 'nutrition') {
      return 'nutrition';
    }

    // Generic follow-up ("tell me more", "what about that") stays on active topic.
    if (detectedIntent === 'wellness') {
      return session.active_topic as Intent;
    }

    return detectedIntent;
  }

  async getSessionState(userId: number, sessionId?: string): Promise<AssistantResponse> {
    const key = this.sanitizeSessionKey(sessionId);
    const session = await this.getOrCreateSession(userId, key);

    return {
      sessionId: session.session_key,
      reply: session.summary || 'Your assistant is ready.',
      topic: session.active_topic || 'wellness',
      responseMode: session.response_mode,
      summary: session.summary,
      suggestions: [],
      chart: null,
      messages: session.messages || [],
    };
  }

  async chat(userId: number, message: string, sessionId?: string, responseMode: AssistantResponseMode = 'concise'): Promise<AssistantResponse> {
    const normalizedMessage = this.normalizeMessage(message);
    if (!normalizedMessage) {
      throw new BadRequestException('Please enter a message for the assistant.');
    }
    if (!/[\p{L}\p{N}]/u.test(normalizedMessage)) {
      throw new BadRequestException('Please enter a clear question using letters or numbers (for example: "What is my meal plan for this week?").');
    }
    if (normalizedMessage.length > 3000) {
      throw new BadRequestException('Message is too long. Please shorten it to under 3000 characters.');
    }

    const key = this.sanitizeSessionKey(sessionId);
    const session = await this.getOrCreateSession(userId, key);
    const history = Array.isArray(session.messages) ? [...session.messages] : [];

    history.push({ role: 'user', content: normalizedMessage, created_at: new Date().toISOString() });
    const generated = await this.buildResponse(userId, normalizedMessage, responseMode, session);

    history.push({
      role: 'assistant',
      content: generated.reply,
      created_at: new Date().toISOString(),
      topic: generated.topic,
      chart: generated.chart,
    });

    const summaryFromFullHistory = this.summarizeHistory(history);
    const compactHistory = this.compactHistory(history);
    const summary = generated.summary || summaryFromFullHistory || this.summarizeHistory(compactHistory) || session.summary;

    session.messages = compactHistory;
    session.summary = summary;
    session.active_topic = generated.topic;
    session.response_mode = responseMode;
    session.context_state = {
      ...(generated.context_state || {}),
      summary,
    } as AssistantContextState;

    await this.sessionRepository.save(session);

    return {
      sessionId: session.session_key,
      reply: generated.reply,
      topic: generated.topic,
      responseMode,
      summary,
      suggestions: generated.suggestions,
      chart: generated.chart,
      notice: generated.notice || null,
      messages: compactHistory,
    };
  }

  async resetSession(userId: number, sessionId?: string) {
    const key = this.sanitizeSessionKey(sessionId);
    const session = await this.sessionRepository.findOne({ where: { user_id: userId, session_key: key } });
    if (!session) {
      return { message: 'Session not found.' };
    }

    await this.sessionRepository.remove(session);
    return { message: 'Session cleared.' };
  }
}