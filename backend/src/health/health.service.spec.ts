import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProgressSnapshot } from '../analytics/progress-snapshot.entity';
import { DietaryPreference } from './dietary-preference.entity';
import { FitnessAssessment } from './fitness-assessment.entity';
import { FitnessGoal } from './fitness-goal.entity';
import { HealthProfile } from './health-profile.entity';
import { HealthService } from './health.service';

describe('HealthService', () => {
  let service: HealthService;
  let healthProfileRepository: jest.Mocked<Repository<HealthProfile>>;
  let fitnessGoalRepository: jest.Mocked<Repository<FitnessGoal>>;
  let fitnessAssessmentRepository: jest.Mocked<Repository<FitnessAssessment>>;
  let progressSnapshotRepository: jest.Mocked<Repository<ProgressSnapshot>>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HealthService,
        {
          provide: getRepositoryToken(HealthProfile),
          useValue: { findOne: jest.fn(), save: jest.fn(), create: jest.fn(), merge: jest.fn() },
        },
        {
          provide: getRepositoryToken(FitnessGoal),
          useValue: { find: jest.fn(), findOne: jest.fn(), save: jest.fn(), create: jest.fn(), merge: jest.fn() },
        },
        {
          provide: getRepositoryToken(FitnessAssessment),
          useValue: { findOne: jest.fn(), save: jest.fn(), create: jest.fn(), merge: jest.fn() },
        },
        {
          provide: getRepositoryToken(DietaryPreference),
          useValue: { find: jest.fn(), findOne: jest.fn(), save: jest.fn(), create: jest.fn(), merge: jest.fn() },
        },
        {
          provide: getRepositoryToken(ProgressSnapshot),
          useValue: { findOne: jest.fn() },
        },
      ],
    }).compile();

    service = module.get(HealthService);
    healthProfileRepository = module.get(getRepositoryToken(HealthProfile));
    fitnessGoalRepository = module.get(getRepositoryToken(FitnessGoal));
    fitnessAssessmentRepository = module.get(getRepositoryToken(FitnessAssessment));
    progressSnapshotRepository = module.get(getRepositoryToken(ProgressSnapshot));
  });

  it('uses the earliest snapshot as the baseline for weight-loss progress scoring', async () => {
    healthProfileRepository.findOne.mockResolvedValue({ user_id: 1, height_cm: 170, weight_kg: 78, activity_level: 'moderate' } as HealthProfile);
    fitnessGoalRepository.find.mockResolvedValue([{ goal_type: 'weight_loss', target_weight_kg: 70 } as FitnessGoal]);
    fitnessAssessmentRepository.findOne.mockResolvedValue({ weekly_activity_days: 3, fitness_level: 'intermediate' } as FitnessAssessment);
    progressSnapshotRepository.findOne.mockResolvedValue({ weight_kg: 90 } as ProgressSnapshot);

    await expect(service.calculateWellnessScore(1)).resolves.toBe(72);
  });

  it('recalculates wellness score when weekly activity frequency changes', async () => {
    healthProfileRepository.findOne.mockResolvedValue({ user_id: 1, height_cm: 170, weight_kg: 78, activity_level: 'moderate' } as HealthProfile);
    fitnessGoalRepository.find.mockResolvedValue([{ goal_type: 'weight_loss', target_weight_kg: 70 } as FitnessGoal]);
    progressSnapshotRepository.findOne.mockResolvedValue({ weight_kg: 90 } as ProgressSnapshot);
    fitnessAssessmentRepository.findOne
      .mockResolvedValueOnce({ weekly_activity_days: 1, fitness_level: 'intermediate' } as FitnessAssessment)
      .mockResolvedValueOnce({ weekly_activity_days: 5, fitness_level: 'intermediate' } as FitnessAssessment);

    const lowActivityScore = await service.calculateWellnessScore(1);
    const highActivityScore = await service.calculateWellnessScore(1);

    expect(highActivityScore).toBeGreaterThan(lowActivityScore);
  });
});