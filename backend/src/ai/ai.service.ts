import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiInsight } from './ai-insight.entity';
import { Groq } from 'groq-sdk';
import { HealthService } from '../health/health.service';

@Injectable()
export class AiService {
  private groq: Groq;

  constructor(
    @InjectRepository(AiInsight)
    private aiInsightRepository: Repository<AiInsight>,
    private healthService: HealthService,
  ) {
    this.groq = new Groq({
      apiKey: process.env.GROQ_API_KEY,
    });
  }

  private async sleep(ms: number) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async createInsightWithRetry(prompt: string) {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await this.groq.chat.completions.create({
          messages: [{ role: 'user', content: prompt }],
          model: 'llama-3.3-70b-versatile',
          temperature: 0.4,
          max_tokens: 380,
        });
      } catch (error) {
        if (attempt === maxAttempts) {
          throw this.mapGroqError(error);
        }
        await this.sleep(350 * attempt);
      }
    }
    throw new BadRequestException('AI service temporarily unavailable');
  }

  private mapGroqError(error: any) {
    const status = Number(error?.status || error?.response?.status || 0);
    const code = String(error?.code || error?.name || '').toLowerCase();
    const message = String(error?.message || '').toLowerCase();

    if (status === 429 || message.includes('rate limit')) {
      return new BadRequestException('AI rate limit reached. Please try again shortly.');
    }
    if (status === 408 || code.includes('timeout') || message.includes('timeout')) {
      return new BadRequestException('AI request timed out. Please retry.');
    }
    if (message.includes('network') || message.includes('fetch') || code.includes('conn')) {
      return new BadRequestException('AI connectivity issue detected. Please retry later.');
    }
    if (status >= 500) {
      return new BadRequestException('AI service is temporarily unavailable. Please try again later.');
    }

    return new BadRequestException('AI returned malformed response or invalid parameters.');
  }

  async generateHealthInsight(userId: number): Promise<AiInsight> {
    const [profile, goals, assessment, dietaryPrefs] = await Promise.all([
      this.healthService.getHealthProfile(userId).catch(() => null),
      this.healthService.getFitnessGoals(userId).catch(() => []),
      this.healthService.getFitnessAssessment(userId).catch(() => null),
      this.healthService.getDietaryPreferences(userId).catch(() => []),
    ]);

    if (!profile || goals.length === 0 || !assessment || dietaryPrefs.length === 0) {
      throw new BadRequestException(
        'Health Data is required before generating AI insights. Please complete Profile, Goal, Assessment, and Dietary sections first.',
      );
    }

    // Get normalized, anonymized user metrics
    const normalizedMetrics = await this.prepareUserMetricsForAI(userId);
    const prompt = this.buildPrompt(normalizedMetrics);

    try {
      const response = await this.createInsightWithRetry(prompt);

      const content = response.choices[0]?.message?.content || 'No insight generated';
      
      // Validate response doesn't contain PII
      const validatedContent = this.validateAndSanitizeResponse(
        content,
        normalizedMetrics.user_metrics.restrictions || [],
      );

      const insight = this.aiInsightRepository.create({
        user_id: userId,
        insight_type: 'health_analysis',
        content: validatedContent,
        priority: this.determinePriority(normalizedMetrics),
      });

      return this.aiInsightRepository.save(insight);
    } catch (error) {
      console.error('AI service error:', error);
      // Fallback to cached or default
      return this.getCachedInsight(userId);
    }
  }

  async prepareUserMetricsForAI(userId: number): Promise<any> {
    const profile = await this.healthService.getHealthProfile(userId).catch(() => null);
    const goals = await this.healthService.getFitnessGoals(userId);
    const assessment = await this.healthService.getFitnessAssessment(userId);
    const dietaryPrefs = await this.healthService.getDietaryPreferences(userId);

    // Normalize and anonymize - remove all PII
    const normalized = {
      user_metrics: {
        current_state: {
          weight: profile?.weight_kg ? Number(profile.weight_kg) : null,
          activity_level: profile?.activity_level || 'unknown',
          bmi: profile?.height_cm && profile?.weight_kg
            ? this.healthService.calculateBMI(Number(profile.height_cm), Number(profile.weight_kg))
            : null,
        },
        target_state: {
          weight: goals[0]?.target_weight_kg ? Number(goals[0].target_weight_kg) : null,
          activity_level: goals[0]?.target_activity_level || 'unknown',
        },
        preferences: [
          ...(assessment?.exercise_types || []),
          assessment?.preferred_environment ? `prefers_${assessment.preferred_environment}` : null,
          assessment?.preferred_time ? `prefers_${assessment.preferred_time}_workouts` : null,
        ].filter(Boolean),
        restrictions: [
          ...(dietaryPrefs[0]?.preferences || []),
          ...(dietaryPrefs[0]?.restrictions || []),
        ],
        fitness_level: assessment?.fitness_level || 'unknown',
        weekly_activity_days: assessment?.weekly_activity_days || 0,
        goal_type: goals[0]?.goal_type || 'general_fitness',
      },
    };

    return normalized;
  }

  private buildPrompt(metrics: any): string {
    const currentState = metrics.user_metrics.current_state;
    const targetState = metrics.user_metrics.target_state;
    const preferences = metrics.user_metrics.preferences || [];
    const restrictions = metrics.user_metrics.restrictions || [];
    const goalType = metrics.user_metrics.goal_type;

    return `You are a health and wellness advisor. Write a SHORT and SPECIFIC response in plain text.

User's Fitness Goal: ${goalType}

Current Health State:
- Weight: ${currentState.weight ? `${currentState.weight}kg` : 'Not provided'}
- BMI: ${currentState.bmi ? currentState.bmi.toFixed(1) : 'Not calculated'}
- Activity Level: ${currentState.activity_level}
- Weekly Activity Days: ${metrics.user_metrics.weekly_activity_days}
- Fitness Level: ${metrics.user_metrics.fitness_level}

Target Goals:
- Target Weight: ${targetState.weight ? `${targetState.weight}kg` : 'Not set'}
- Target Activity Level: ${targetState.activity_level}

Preferences: ${preferences.length > 0 ? preferences.join(', ') : 'None specified'}
Dietary Restrictions: ${restrictions.length > 0 ? restrictions.join(', ') : 'None'}

Output requirements (strict):
- Use exactly 4 numbered lines (1..4), each on a new line.
- Each line should be concise but informative (1-2 short sentences).
- Keep total response under 900 characters.
- Be concrete with the given metrics, no generic filler.
- Mention goal (${goalType}) directly at least once.
- Include only safe advice, no diagnosis.

Few-shot output examples:
Example 1:
1) Current status supports weight_loss with moderate activity and stable routine.
2) Progress is positive because weekly activity consistency is improving toward target.
3) This week add one resistance session and keep meal timing consistent on workdays.
4) Use high-protein, high-fiber meals that avoid listed restrictions and improve satiety.

Example 2:
1) Current status shows low activity baseline for muscle_gain and below-target training frequency.
2) Progress is early-stage but actionable with structured sessions and recovery focus.
3) This week schedule 3 strength workouts and increase daily movement by short walks.
4) Add protein-rich meals with tolerated carb sources after training sessions.

Line meaning:
1) Current status summary.
2) Progress toward goal summary.
3) Most important next action this week.
4) One nutrition/training tip respecting restrictions.

Important: Do NOT include personally identifiable information.`;
  }

  private validateAndSanitizeResponse(content: string, restrictions: string[]): string {
    // Remove potential PII patterns (emails, names, etc.)
    let sanitized = content;
    
    // Remove email patterns
    sanitized = sanitized.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email]');
    
    // Remove recommendations that conflict with dietary restrictions.
    const lowerRestrictions = restrictions.map((r) => String(r).toLowerCase());
    if (lowerRestrictions.includes('dairy_free')) {
      sanitized = sanitized.replace(/\b(milk|cheese|yogurt|dairy)\b/gi, 'dairy-free alternative');
    }
    if (lowerRestrictions.includes('gluten_free')) {
      sanitized = sanitized.replace(/\b(wheat|bread|pasta|gluten)\b/gi, 'gluten-free option');
    }

    // Basic validation - check if response seems reasonable
    if (sanitized.length < 50) {
      return 'Keep activity regular, eat balanced meals, and follow your weekly goal plan.';
    }

    // Keep insights readable while allowing practical detail.
    if (sanitized.length > 900) {
      sanitized = sanitized.slice(0, 900).trim();
      if (!/[.!?]$/.test(sanitized)) {
        sanitized += '.';
      }
    }
    
    return sanitized;
  }

  private determinePriority(metrics: any): string {
    const bmi = metrics.user_metrics.current_state.bmi;
    const activityDays = metrics.user_metrics.weekly_activity_days;
    
    if (bmi && (bmi < 18.5 || bmi >= 30)) return 'high';
    if (activityDays < 2) return 'high';
    if (activityDays < 4) return 'medium';
    return 'low';
  }

  async getUserInsights(userId: number): Promise<AiInsight[]> {
    return this.aiInsightRepository.find({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
      take: 50,
    });
  }

  async getLatestInsight(userId: number): Promise<AiInsight | null> {
    return this.aiInsightRepository.findOne({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
    });
  }

  private async getCachedInsight(userId: number): Promise<AiInsight> {
    const cached = await this.aiInsightRepository.findOne({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
    });
    if (cached) return cached;

    const defaultInsight = this.aiInsightRepository.create({
      user_id: userId,
      insight_type: 'health_analysis',
      content: 'Keep activity regular, eat balanced meals, and follow your weekly goal plan.',
      priority: 'medium',
    });
    return this.aiInsightRepository.save(defaultInsight);
  }
}