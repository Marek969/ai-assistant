import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { HealthService } from '../health/health.service';
import { AiInsight } from './ai-insight.entity';
import { AiService } from './ai.service';

describe('AiService', () => {
  let service: AiService;
  let aiInsightRepository: jest.Mocked<Repository<AiInsight>>;
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(async () => {
    process.env.GROQ_API_KEY = 'test-key';
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        {
          provide: getRepositoryToken(AiInsight),
          useValue: {
            create: jest.fn(),
            save: jest.fn(),
            findOne: jest.fn(),
            find: jest.fn(),
          },
        },
        {
          provide: HealthService,
          useValue: {
            getHealthProfile: jest.fn(),
            getFitnessGoals: jest.fn(),
            getFitnessAssessment: jest.fn(),
            getDietaryPreferences: jest.fn(),
            calculateBMI: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(AiService);
    aiInsightRepository = module.get(getRepositoryToken(AiInsight));
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('returns the most recent cached recommendation when the AI provider is unavailable', async () => {
    const cachedInsight = {
      id: 7,
      user_id: 1,
      content: 'Cached recommendation for a muscle gain goal.',
      priority: 'medium',
      created_at: new Date('2026-03-12T12:00:00Z'),
    } as AiInsight;
    const healthService = (service as unknown as { healthService: jest.Mocked<HealthService> }).healthService;

    healthService.getHealthProfile.mockResolvedValue({ weight_kg: 78, height_cm: 170, activity_level: 'moderate' } as never);
    healthService.getFitnessGoals.mockResolvedValue([{ goal_type: 'muscle_gain', target_weight_kg: 82, target_activity_level: 'active' }] as never);
    healthService.getFitnessAssessment.mockResolvedValue({ weekly_activity_days: 4, fitness_level: 'intermediate', exercise_types: ['strength'] } as never);
    healthService.getDietaryPreferences.mockResolvedValue([{ restrictions: ['dairy_free'], preferences: [] }] as never);
    healthService.calculateBMI.mockReturnValue(26.99);
    aiInsightRepository.findOne.mockResolvedValue(cachedInsight);
    (service as unknown as { groq: { chat: { completions: { create: jest.Mock } } } }).groq = {
      chat: {
        completions: {
          create: jest.fn().mockRejectedValue(new Error('provider unavailable')),
        },
      },
    };

    await expect(service.generateHealthInsight(1)).resolves.toBe(cachedInsight);
  });
});