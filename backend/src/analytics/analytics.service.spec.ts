import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { HealthService } from '../health/health.service';
import { ProgressSnapshot } from './progress-snapshot.entity';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let progressSnapshotRepository: jest.Mocked<Repository<ProgressSnapshot>>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        {
          provide: getRepositoryToken(ProgressSnapshot),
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
            calculateWellnessScore: jest.fn(),
            getFitnessAssessment: jest.fn(),
            calculateBMI: jest.fn(),
            getFitnessGoals: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(AnalyticsService);
    progressSnapshotRepository = module.get(getRepositoryToken(ProgressSnapshot));
  });

  it('returns the latest snapshot instead of failing on duplicate timestamps', async () => {
    const healthService = moduleRefHealthService(service);
    const existingSnapshot = { id: 99, user_id: 1, weight_kg: 70, recorded_at: new Date('2026-03-13T10:00:00Z') } as ProgressSnapshot;

    healthService.getHealthProfile.mockResolvedValue({ weight_kg: 70, height_cm: 170 });
    healthService.calculateWellnessScore.mockResolvedValue(76);
    healthService.getFitnessAssessment.mockResolvedValue({ weekly_activity_days: 4 });
    healthService.calculateBMI.mockReturnValue(24.22);
    progressSnapshotRepository.create.mockReturnValue(existingSnapshot);
    progressSnapshotRepository.save.mockRejectedValue({ code: '23505' });
    progressSnapshotRepository.findOne.mockResolvedValue(existingSnapshot);

    await expect(service.createSnapshot(1)).resolves.toBe(existingSnapshot);
  });
});

function moduleRefHealthService(service: AnalyticsService) {
  return (service as unknown as { healthService: jest.Mocked<HealthService> }).healthService;
}