import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { MailerService } from '@nestjs-modules/mailer';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { AuthService } from './auth.service';
import { User } from '../user/user.entity';

describe('AuthService', () => {
  let service: AuthService;
  let userRepository: jest.Mocked<Repository<User>>;
  let jwtService: jest.Mocked<JwtService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: getRepositoryToken(User),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
            create: jest.fn(),
          },
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn(),
            verify: jest.fn(),
          },
        },
        {
          provide: MailerService,
          useValue: {
            sendMail: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(AuthService);
    userRepository = module.get(getRepositoryToken(User));
    jwtService = module.get(JwtService);
  });

  it('returns a 2FA challenge instead of tokens when the account requires it', async () => {
    const user = {
      id: 1,
      email: 'user@example.com',
      password_hash: await bcrypt.hash('Password123', 10),
      email_verified: true,
      twofa_enabled: true,
    } as User;

    userRepository.findOne.mockResolvedValue(user);

    await expect(service.login('user@example.com', 'Password123')).resolves.toEqual({
      requires_2fa: true,
      message: 'Two-factor authentication code required to complete sign in.',
    });
  });

  it('rejects login when the supplied 2FA code is invalid', async () => {
    const user = {
      id: 1,
      email: 'user@example.com',
      password_hash: await bcrypt.hash('Password123', 10),
      email_verified: true,
      twofa_enabled: true,
    } as User;

    userRepository.findOne.mockResolvedValue(user);
    jest.spyOn(service, 'verify2FA').mockResolvedValue(false);

    await expect(service.login('user@example.com', 'Password123', '000000')).rejects.toThrow(UnauthorizedException);
  });

  it('issues tokens after a valid 2FA code is provided', async () => {
    const user = {
      id: 1,
      email: 'user@example.com',
      password_hash: await bcrypt.hash('Password123', 10),
      email_verified: true,
      twofa_enabled: true,
    } as User;

    userRepository.findOne.mockResolvedValue(user);
    userRepository.save.mockImplementation(async (savedUser) => savedUser as User);
    jwtService.sign.mockImplementation((payload: object, options?: { expiresIn?: string }) => (
      options?.expiresIn === '7d' ? 'refresh-token' : 'access-token'
    ));
    jest.spyOn(service, 'verify2FA').mockResolvedValue(true);

    const result = await service.login('user@example.com', 'Password123', '123456');

    expect(result).toEqual({ access_token: 'access-token', refresh_token: 'refresh-token' });
    expect(userRepository.save).toHaveBeenCalledTimes(1);
    await expect(bcrypt.compare('refresh-token', user.refresh_token as string)).resolves.toBe(true);
  });

  it('issues a new access token from a valid refresh token', async () => {
    const rawRefreshToken = 'refresh-token';
    const user = {
      id: 9,
      email: 'refresh@example.com',
      refresh_token: await bcrypt.hash(rawRefreshToken, 10),
    } as User;

    jwtService.verify.mockReturnValue({ sub: 9 } as never);
    jwtService.sign.mockReturnValue('new-access-token');
    userRepository.findOne.mockResolvedValue(user);

    await expect(service.refreshToken(rawRefreshToken)).resolves.toEqual({ access_token: 'new-access-token' });
  });
});