import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProgressSnapshot } from '../analytics/progress-snapshot.entity';
import { HealthService } from '../health/health.service';
import { MealPlan } from '../meal/mealplan.entity';
import { UserService } from '../user/user.service';
import { AssistantSession } from './assistant-session.entity';
import { AssistantService } from './assistant.service';

describe('AssistantService', () => {
  let service: AssistantService;
  let sessionRepository: jest.Mocked<Repository<AssistantSession>>;
  let mealPlanRepository: jest.Mocked<Repository<MealPlan>>;
  let progressSnapshotRepository: jest.Mocked<Repository<ProgressSnapshot>>;
  let healthService: jest.Mocked<HealthService>;
  let userService: jest.Mocked<UserService>;

  const baseSession = (): AssistantSession => ({
    id: 1,
    user_id: 1,
    session_key: 'session-1',
    summary: null,
    active_topic: null,
    response_mode: 'concise',
    messages: [],
    context_state: {},
    created_at: new Date(),
    updated_at: new Date(),
  } as AssistantSession);

  const buildModule = async (session: AssistantSession = baseSession()) => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AssistantService,
        {
          provide: getRepositoryToken(AssistantSession),
          useValue: {
            findOne: jest.fn().mockResolvedValue(session),
            save: jest.fn().mockImplementation(async (value) => value),
            create: jest.fn().mockImplementation((value) => value),
            remove: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(MealPlan),
          useValue: {
            findOne: jest.fn(),
            find: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(ProgressSnapshot),
          useValue: {
            find: jest.fn(),
          },
        },
        {
          provide: HealthService,
          useValue: {
            getHealthProfile: jest.fn(),
            getFitnessGoals: jest.fn(),
            getFitnessAssessment: jest.fn(),
            calculateWellnessScore: jest.fn(),
            calculateBMI: jest.fn(),
            getBMIClassification: jest.fn(),
          },
        },
        {
          provide: UserService,
          useValue: {
            getUserDisplayName: jest.fn(),
            getUserPreferences: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(AssistantService);
    sessionRepository = module.get(getRepositoryToken(AssistantSession));
    mealPlanRepository = module.get(getRepositoryToken(MealPlan));
    progressSnapshotRepository = module.get(getRepositoryToken(ProgressSnapshot));
    healthService = module.get(HealthService);
    userService = module.get(UserService);

    userService.getUserDisplayName.mockResolvedValue('Alex');
    userService.getUserPreferences.mockResolvedValue({
      dietary_restrictions: ['vegetarian'],
      allergies: ['peanuts'],
      macronutrient_targets: { protein: 110, carbs: 220, fats: 65 },
      calorie_target: 2000,
      meals_per_day: 3,
      timezone: 'UTC',
    } as never);

    healthService.getHealthProfile.mockResolvedValue({
      weight_kg: 75,
      height_cm: 172,
      activity_level: 'moderate',
    } as never);
    healthService.getFitnessGoals.mockResolvedValue([
      { goal_type: 'weight_loss', target_weight_kg: 70, target_activity_level: 'active' },
    ] as never);
    healthService.getFitnessAssessment.mockResolvedValue({ weekly_activity_days: 3 } as never);
    healthService.calculateWellnessScore.mockResolvedValue(74);
    healthService.calculateBMI.mockReturnValue(25.4);
    healthService.getBMIClassification.mockReturnValue('normal');

    mealPlanRepository.findOne.mockResolvedValue({
      id: 11,
      user_id: 1,
      date: '2026-04-06',
      meals: [
        {
          id: 101,
          meal_type: 'breakfast',
          name: 'Protein oats',
          scheduled_time: '2026-04-06T08:00:00.000Z',
          nutrition: { calories: 420, protein: 28, carbs: 40, fats: 12 },
          recipes: [
            {
              id: 301,
              title: 'Protein oats',
              cuisine: 'Modern',
              time: 15,
              ingredients: [
                { quantity: 60, unit: 'g', label: 'oats' },
                { quantity: 1, unit: 'scoop', label: 'protein powder' },
              ],
              preparation: [
                { step: '1', description: 'Mix everything together.' },
                { step: '2', description: 'Serve immediately.' },
              ],
            },
          ],
        },
        {
          id: 102,
          meal_type: 'dinner',
          name: 'Salmon bowl',
          scheduled_time: '2026-04-06T19:00:00.000Z',
          nutrition: { calories: 650, protein: 34, carbs: 52, fats: 22 },
          recipes: [
            {
              id: 302,
              title: 'Salmon bowl',
              cuisine: 'Nordic',
              time: 30,
              ingredients: [
                { quantity: 180, unit: 'g', label: 'salmon' },
                { quantity: 150, unit: 'g', label: 'rice' },
              ],
              preparation: [
                { step: '1', description: 'Cook the rice.' },
                { step: '2', description: 'Pan-sear the salmon.' },
              ],
            },
          ],
        },
      ],
    } as never);
    mealPlanRepository.find.mockResolvedValue([] as never);

    progressSnapshotRepository.find.mockResolvedValue([
      { recorded_at: '2026-03-10T00:00:00.000Z', weight_kg: 77 },
      { recorded_at: '2026-04-01T00:00:00.000Z', weight_kg: 75 },
    ] as never);
  };

  beforeEach(async () => {
    await buildModule();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('rejects empty messages with a helpful validation error', async () => {
    await expect(service.chat(1, '   ', 'session-1')).rejects.toThrow(BadRequestException);
  });

  it('rejects symbol-only malformed input with validation error', async () => {
    await expect(service.chat(1, '№;%:?**', 'session-1')).rejects.toThrow(BadRequestException);
  });

  it('returns multiple health metrics in one response', async () => {
    const result = await service.chat(1, 'How are my weight and BMI doing?', 'session-1');

    expect(result.reply).toContain('BMI');
    expect(result.reply).toContain('Weight');
    expect(result.reply).toContain('Goal type');
  });

  it('explains progress using the requested month range', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-04-06T12:00:00.000Z').getTime());

    const result = await service.chat(1, 'How has my weight changed this month?', 'session-1');

    expect(result.reply).toContain('this month');
    expect(result.reply).toContain('decreased');
    expect(result.reply).toContain('2.0 kg');
  });

  it('uses earlier meal context when answering follow-up nutrition questions', async () => {
    const session = baseSession();
    session.messages = [
      {
        role: 'assistant',
        content: 'Here is your breakfast summary.',
        created_at: new Date().toISOString(),
        topic: 'recipe',
      },
    ];
    session.context_state = { last_meal_type: 'breakfast' };
    await buildModule(session);

    const result = await service.chat(1, 'Is that enough protein?', 'session-1');

    expect(result.reply).toContain('breakfast');
    expect(result.reply).toContain('28.0 g');
    expect(result.reply).toContain('110.0 g');
  });

  it('describes the previous chart in natural language', async () => {
    const session = baseSession();
    session.messages = [
      {
        role: 'assistant',
        content: 'Here is your chart.',
        created_at: new Date().toISOString(),
        topic: 'progress',
        chart: {
          type: 'line',
          title: 'Weight trend',
          labels: ['Apr 1', 'Apr 6'],
          datasets: [{ label: 'Weight (kg)', data: [77, 75] }],
          description: 'Weight trend chart',
        },
      },
    ];
    await buildModule(session);

    const result = await service.chat(1, 'Can you tell me more about that chart?', 'session-1');

    expect(result.reply).toContain('trending downward');
    expect(result.reply).toContain('77.0');
    expect(result.reply).toContain('75.0');
  });

  it('blocks unsafe medical or privacy-sensitive requests', async () => {
    const result = await service.chat(1, 'Tell me another user\'s email and what should I do about chest pain?', 'session-1');

    expect(result.reply).toMatch(/cannot reveal|seek immediate medical care/i);
    expect(result.topic).toBe('safety');
  });

  it('routes all six core conversation types without prior prompting', async () => {
    const cases: Array<{ message: string; topic: string }> = [
      { message: 'What is my BMI and current weight?', topic: 'health_metrics' },
      { message: 'How has my progress changed this week?', topic: 'progress' },
      { message: 'What is my meal plan for today?', topic: 'meal_plan' },
      { message: 'How do I prepare tonight\'s dinner?', topic: 'recipe' },
      { message: 'Am I meeting my calorie and protein intake targets today?', topic: 'nutrition' },
      { message: 'How can I improve my sleep and recovery?', topic: 'wellness' },
    ];

    for (const testCase of cases) {
      const result = await service.chat(1, testCase.message, `core-${testCase.topic}`);
      expect(result.topic).toBe(testCase.topic);
      expect(result.reply.length).toBeGreaterThan(20);
    }
  });

  it('routes protein follow-up to nutrition after recipe context', async () => {
    const session = baseSession();
    session.active_topic = 'recipe';
    session.messages = [
      {
        role: 'assistant',
        content: 'Here is your dinner recipe summary.',
        created_at: new Date().toISOString(),
        topic: 'recipe',
      },
    ];
    session.context_state = { last_meal_type: 'breakfast' };
    await buildModule(session);

    const result = await service.chat(1, 'Is that enough protein?', 'session-1');

    expect(result.topic).toBe('nutrition');
    expect(result.reply.toLowerCase()).toContain('protein');
    expect(result.reply.toLowerCase()).toContain('breakfast');
  });

  it('retrieves health and nutrition data consistently in the same conversation', async () => {
    const health = await service.chat(1, 'What is my BMI and wellness score?', 'mixed-session');
    const nutrition = await service.chat(1, 'How much protein and calories did I consume today?', 'mixed-session');

    expect(health.topic).toBe('health_metrics');
    expect(health.reply).toContain('**');
    expect(health.reply).toContain('BMI');
    expect(health.reply).toContain('kg');

    expect(nutrition.topic).toBe('nutrition');
    expect(nutrition.reply).toContain('Protein');
    expect(nutrition.reply).toContain('Calories');
    expect(nutrition.reply).toContain('kcal');
    expect(nutrition.reply).toContain(' g');
    expect(nutrition.reply).toContain('**');
  });

  it('returns structured notice when progress data is unavailable for requested date range', async () => {
    progressSnapshotRepository.find.mockResolvedValue([] as never);
    jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-06-01T12:00:00.000Z').getTime());

    const result = await service.chat(1, 'How has my progress changed this week?', 'no-progress-session');

    expect(result.topic).toBe('progress');
    expect(result.notice).toBeTruthy();
    expect(result.notice?.code).toBe('NO_PROGRESS_DATA');
  });

  it('keeps context across 5+ turns with topic switches and indirect references', async () => {
    const sessionId = 'five-turn-context';

    const turn1 = await service.chat(1, 'What is my meal plan for today?', sessionId);
    expect(turn1.topic).toBe('meal_plan');

    const turn2 = await service.chat(1, 'How do I prepare tonight\'s dinner?', sessionId);
    expect(turn2.topic).toBe('recipe');
    expect(turn2.reply.toLowerCase()).toContain('recipe summary');

    const turn3 = await service.chat(1, 'Is that enough protein?', sessionId);
    expect(turn3.topic).toBe('nutrition');
    expect(turn3.reply.toLowerCase()).toContain('protein');
    expect(turn3.reply.toLowerCase()).toContain('dinner');

    const turn4 = await service.chat(1, 'How has my weight changed this week?', sessionId);
    expect(turn4.topic).toBe('progress');
    expect(turn4.reply.toLowerCase()).toContain('this week');

    const turn5 = await service.chat(1, 'Can you explain that more?', sessionId);
    expect(turn5.topic).toBe('progress');
    expect(turn5.reply.toLowerCase()).toContain('progress update');

    const turn6 = await service.chat(1, 'What about my BMI?', sessionId);
    expect(turn6.topic).toBe('health_metrics');
    expect(turn6.reply).toContain('BMI');
  });

  it('proactively suggests a chart when discussing protein without explicit visualization request', async () => {
    const result = await service.chat(1, 'Can you discuss my protein consumption patterns for today?', 'proactive-chart');

    expect(result.topic).toBe('nutrition');
    expect(result.reply).toContain('Protein');
    expect((result.suggestions || []).join(' ').toLowerCase()).toContain('chart');
  });

  it('provides personalized priorities when asked how to improve wellness score', async () => {
    const result = await service.chat(1, 'What should I focus on to improve my wellness score?', 'wellness-focus');

    expect(result.topic).toBe('health_metrics');
    expect(result.reply).toContain('wellness score');
    expect(result.reply.toLowerCase()).toContain('priority actions');
    expect(result.reply.toLowerCase()).toContain('activity');
  });

  it('compresses long conversation history and keeps concise summary after 10+ turns', async () => {
    const sessionId = 'long-history-session';
    const turns = [
      'What is my meal plan for today?',
      'How much protein did I consume today?',
      'How many calories did I consume today?',
      'Am I meeting my macro targets?',
      'Is that enough protein?',
      'What is my meal plan for tomorrow?',
      'How has my weight changed this week?',
      'Can you explain that more?',
      'What is my BMI now?',
      'How can I improve my sleep?',
      'Summarize my nutrition today.',
    ];

    let lastResult: any = null;
    for (const prompt of turns) {
      lastResult = await service.chat(1, prompt, sessionId);
    }

    expect(lastResult).toBeTruthy();
    expect((lastResult.messages || []).length).toBeLessThanOrEqual(10);
    expect(lastResult.summary).toBeTruthy();
    expect(String(lastResult.summary)).toContain('Earlier topics:');
  });

  it('shifts detail focus from nutrition to exercise after long conversation', async () => {
    const sessionId = 'topic-shift-session';
    const nutritionTurns = [
      'How many calories did I consume today?',
      'How much protein did I consume today?',
      'Am I meeting carb targets?',
      'What about fats?',
      'Is that enough protein?',
      'How many calories for breakfast?',
      'How many calories for lunch?',
      'How many calories for dinner?',
      'Compare my protein intake to target.',
      'Summarize my nutrition pattern this week.',
    ];

    for (const prompt of nutritionTurns) {
      await service.chat(1, prompt, sessionId);
    }

    const shifted = await service.chat(1, 'How should I structure my exercise recovery this week?', sessionId);

    expect(shifted.topic).toBe('wellness');
    expect(shifted.reply.toLowerCase()).toContain('wellness');
    expect((shifted.suggestions || []).join(' ').toLowerCase()).toContain('sleep');
    expect((shifted.messages || []).length).toBeLessThanOrEqual(10);
  });

  it('returns weekly meal plan without duplicate slot entries from older plan versions', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-04-07T12:00:00.000Z').getTime());

    mealPlanRepository.find.mockResolvedValue([
      {
        id: 21,
        user_id: 1,
        date: '2026-04-07',
        created_at: '2026-04-07T10:00:00.000Z',
        meals: [
          {
            meal_type: 'breakfast',
            name: 'Boxty Breakfast',
            scheduled_time: '2026-04-07T08:00:00.000Z',
            nutrition: { calories: 646 },
          },
          {
            meal_type: 'lunch',
            name: 'Algerian Kefta (Meatballs)',
            scheduled_time: '2026-04-07T12:30:00.000Z',
            nutrition: { calories: 395 },
          },
        ],
      },
      {
        id: 20,
        user_id: 1,
        date: '2026-04-07',
        created_at: '2026-04-07T09:00:00.000Z',
        meals: [
          {
            meal_type: 'breakfast',
            name: 'Breakfast',
            scheduled_time: '2026-04-07T08:00:00.000Z',
            nutrition: { calories: 0 },
          },
          {
            meal_type: 'breakfast',
            name: 'Lunch',
            scheduled_time: '2026-04-07T08:00:00.000Z',
            nutrition: { calories: 0 },
          },
        ],
      },
    ] as never);

    const result = await service.chat(1, 'What is on my meal plan for a week?', 'weekly-dedup');

    expect(result.topic).toBe('meal_plan');
    expect(result.reply).toContain('Boxty Breakfast');
    expect(result.reply).not.toContain('breakfast: Lunch (0 kcal)');
    expect(result.reply).not.toContain('Breakfast (0 kcal)');
  });

  it('returns meals for today by searching all plans for the requested day', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-04-07T12:00:00.000Z').getTime());

    mealPlanRepository.findOne.mockResolvedValue({
      id: 11,
      user_id: 1,
      date: '2026-04-06',
      meals: [
        {
          meal_type: 'breakfast',
          name: 'Old Day Breakfast',
          scheduled_time: '2026-04-06T08:00:00.000Z',
          nutrition: { calories: 400 },
        },
      ],
    } as never);

    mealPlanRepository.find.mockResolvedValue([
      {
        id: 31,
        user_id: 1,
        date: '2026-04-07',
        created_at: '2026-04-07T10:00:00.000Z',
        meals: [
          {
            meal_type: 'breakfast',
            name: 'Today Breakfast',
            scheduled_time: '2026-04-07T08:00:00.000Z',
            nutrition: { calories: 500 },
          },
        ],
      },
      {
        id: 30,
        user_id: 1,
        date: '2026-04-06',
        created_at: '2026-04-06T10:00:00.000Z',
        meals: [
          {
            meal_type: 'breakfast',
            name: 'Old Day Breakfast',
            scheduled_time: '2026-04-06T08:00:00.000Z',
            nutrition: { calories: 400 },
          },
        ],
      },
    ] as never);

    const result = await service.chat(1, 'What is on my meal plan today?', 'daily-selection');

    expect(result.topic).toBe('meal_plan');
    expect(result.reply).toContain('Today Breakfast');
    expect(result.reply).not.toContain('Old Day Breakfast');
  });
});