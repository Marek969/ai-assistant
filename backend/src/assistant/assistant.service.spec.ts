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
});