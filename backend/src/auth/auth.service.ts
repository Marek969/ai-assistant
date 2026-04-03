import { Injectable, UnauthorizedException, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { MailerService } from '@nestjs-modules/mailer';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sgMail = require('@sendgrid/mail');
import * as bcrypt from 'bcryptjs';
import { User } from '../user/user.entity';
import * as speakeasy from 'speakeasy';
import * as qrcode from 'qrcode';

export type AuthTokensResponse = { access_token: string; refresh_token: string; requires_2fa?: false };
export type TwoFactorChallengeResponse = { requires_2fa: true; message: string };
export type LoginResponse = AuthTokensResponse | TwoFactorChallengeResponse;

@Injectable()
export class AuthService {
  private readonly frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  private readonly backendUrl = process.env.BACKEND_URL || 'http://localhost:3001';

  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    private jwtService: JwtService,
    private mailerService: MailerService,
  ) {}

  private deriveDisplayName(email?: string | null, fallbackName?: string | null): string | null {
    const explicit = String(fallbackName || '').trim();
    if (explicit) {
      return explicit;
    }

    const emailPrefix = String(email || '').split('@')[0].trim();
    if (!emailPrefix) {
      return null;
    }

    return emailPrefix
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  private async sendEmail(options: { to: string; subject: string; html: string }): Promise<boolean> {
    const sendGridApiKey = process.env.SENDGRID_API_KEY;
    const mailFromAddress = process.env.MAIL_FROM_EMAIL;

    if (sendGridApiKey && mailFromAddress) {
      try {
        sgMail.setApiKey(sendGridApiKey);
        await sgMail.send({
          to: options.to,
          from: mailFromAddress,
          subject: options.subject,
          html: options.html,
        });
        return true;
      } catch (error) {
        console.error('Failed to send email with SendGrid:', error);
      }
    }

    try {
      await this.mailerService.sendMail({
        to: options.to,
        from: mailFromAddress,
        subject: options.subject,
        html: options.html,
      });
      return true;
    } catch (error) {
      console.error('Failed to send email with SMTP mailer:', error);
      return false;
    }
  }

  async register(email: string, password: string): Promise<{ message: string; email_sent: boolean; dev_verification_token?: string }> {
    const existingUser = await this.userRepository.findOne({ where: { email } });
    if (existingUser) {
      throw new ConflictException('User already exists');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = this.userRepository.create({
      email,
      display_name: this.deriveDisplayName(email),
      password_hash: hashedPassword,
      email_verified: false,
    });
    await this.userRepository.save(user);

    // Generate verification token here so we can return it if SMTP fails
    const verificationToken = this.jwtService.sign(
      { sub: user.id, type: 'email_verification' },
      { expiresIn: '24h' },
    );

    const verificationUrl = `${this.backendUrl}/auth/verify-email?token=${verificationToken}`;
    const emailSent = await this.sendEmail({
      to: user.email,
      subject: 'Verify your email',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #0f766e;">Welcome to Numbers Don\'t Lie</h2>
          <p>Thanks for registering. Verify your email address to activate your account.</p>
          <p style="margin: 24px 0;">
            <a href="${verificationUrl}" style="background: #0f766e; color: #fff; padding: 12px 22px; border-radius: 8px; text-decoration: none; display: inline-block;">Verify email</a>
          </p>
          <p>If the button does not work, open this link directly:</p>
          <p><a href="${verificationUrl}">${verificationUrl}</a></p>
        </div>
      `,
    });

    const exposeDevTokens = process.env.EXPOSE_DEV_AUTH_TOKENS === 'true';

    if (!emailSent && exposeDevTokens) {
      console.log(`[DEV] Verification token for ${email}: ${verificationToken}`);
    }

    return {
      message: emailSent
        ? 'Registration successful. Check your email to verify your account before logging in.'
        : 'Registration successful, but verification email could not be sent. Please try again later or contact support.',
      email_sent: emailSent,
      dev_verification_token: !emailSent && exposeDevTokens ? verificationToken : undefined,
    };
  }

  async login(email: string, password: string, token?: string): Promise<LoginResponse> {
    const user = await this.userRepository.findOne({ where: { email } });
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Check email verification
    if (!user.email_verified) {
      throw new UnauthorizedException('Email not verified. Please check your email for the verification link.');
    }

    if (user.twofa_enabled) {
      if (!token) {
        return {
          requires_2fa: true,
          message: 'Two-factor authentication code required to complete sign in.',
        };
      }

      const isValidTwoFactorToken = await this.verify2FA(user.id, token);
      if (!isValidTwoFactorToken) {
        throw new UnauthorizedException('Invalid 2FA token');
      }
    }

    return this.generateTokens(user);
  }

  async generateTokens(user: User): Promise<AuthTokensResponse> {
    const payload = { sub: user.id, email: user.email };
    const accessToken = this.jwtService.sign(payload);
    const refreshToken = this.generateRefreshToken(user.id);
    user.refresh_token = await bcrypt.hash(refreshToken, 10);
    await this.userRepository.save(user);

    return { access_token: accessToken, refresh_token: refreshToken };
  }

  async validateUser(payload: any): Promise<User> {
    const user = await this.userRepository.findOne({ where: { id: payload.sub } });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return user;
  }

  async validateUserByEmailAndPassword(email: string, password: string): Promise<User | null> {
    const user = await this.userRepository.findOne({ where: { email } });
    if (user && (await bcrypt.compare(password, user.password_hash))) {
      return user;
    }
    return null;
  }

  async oauthLogin(profile: any, provider: string): Promise<{ access_token: string; refresh_token: string }> {
    const email = profile.emails?.[0]?.value;

    // 1. Find by OAuth id+provider
    let user = await this.userRepository.findOne({ where: { oauth_id: profile.id, oauth_provider: provider } });

    if (!user && email) {
      // 2. Find existing user by email — link OAuth to existing account
      user = await this.userRepository.findOne({ where: { email } });
      if (user) {
        // Do not allow OAuth to bypass mandatory email verification for local signups.
        if (!user.email_verified && !user.oauth_provider) {
          throw new UnauthorizedException('Email not verified. Please verify your email before using social login.');
        }
        user.oauth_id = profile.id;
        user.oauth_provider = provider;
        await this.userRepository.save(user);
      }
    }

    if (!user) {
      // 3. Create new user
      user = this.userRepository.create({
        email,
        display_name: this.deriveDisplayName(email, profile.displayName || profile.username),
        oauth_provider: provider,
        oauth_id: profile.id,
        email_verified: true,
      });
      await this.userRepository.save(user);
    }

    const payload = { sub: user.id, email: user.email };
    const accessToken = this.jwtService.sign(payload);
    const refreshToken = this.generateRefreshToken(user.id);
    user.refresh_token = await bcrypt.hash(refreshToken, 10);
    await this.userRepository.save(user);

    return { access_token: accessToken, refresh_token: refreshToken };
  }

  async refreshToken(refreshToken: string): Promise<{ access_token: string }> {
    let payload: { sub: number };
    try {
      payload = this.jwtService.verify(refreshToken) as { sub: number };
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.userRepository.findOne({ where: { id: payload.sub } });
    if (!user || !user.refresh_token) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const isValidHash = await bcrypt.compare(refreshToken, user.refresh_token);
    if (!isValidHash) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const accessPayload = { sub: user.id, email: user.email };
    const accessToken = this.jwtService.sign(accessPayload);
    return { access_token: accessToken };
  }

  private generateRefreshToken(userId: number): string {
    return this.jwtService.sign({ sub: userId }, { expiresIn: '7d' });
  }


  // 2FA methods
  async enable2FA(userId: number): Promise<{ qrCodeUrl: string; secret: string }> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    const secret = speakeasy.generateSecret({ name: `Wellness App (${user.email})` });
    user.twofa_secret = secret.base32;
    await this.userRepository.save(user);

    const qrCodeUrl = await qrcode.toDataURL(secret.otpauth_url);
    return { qrCodeUrl, secret: secret.base32 };
  }

  async verify2FA(userId: number, token: string): Promise<boolean> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user || !user.twofa_secret) return false;

    const normalizedToken = String(token || '').replace(/\s+/g, '');

    return speakeasy.totp.verify({
      secret: user.twofa_secret,
      encoding: 'base32',
      token: normalizedToken,
      // Allow a one-step (30s) tolerance to avoid false negatives from minor clock skew.
      window: 1,
    });
  }

  async confirm2FA(userId: number, token: string): Promise<void> {
    const isValid = await this.verify2FA(userId, token);
    if (!isValid) throw new UnauthorizedException('Invalid 2FA token');

    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    
    user.twofa_enabled = true;
    await this.userRepository.save(user);
  }

  async disable2FA(userId: number): Promise<void> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    
    user.twofa_enabled = false;
    user.twofa_secret = null;
    await this.userRepository.save(user);
  }

  // Email verification
  async sendVerificationEmail(userId: number): Promise<{ token: string; emailSent: boolean }> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const token = this.jwtService.sign({ sub: user.id, type: 'email_verification' }, { expiresIn: '24h' });
    const verificationUrl = `${this.backendUrl}/auth/verify-email?token=${token}`;

    const emailSent = await this.sendEmail({
      to: user.email,
      subject: 'Verify your email',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #0f766e;">Verify your email</h2>
          <p>Confirm your email address to finish setting up your account.</p>
          <p style="margin: 24px 0;">
            <a href="${verificationUrl}" style="background: #0f766e; color: #fff; padding: 12px 22px; border-radius: 8px; text-decoration: none; display: inline-block;">Verify email</a>
          </p>
          <p><a href="${verificationUrl}">${verificationUrl}</a></p>
        </div>
      `,
    });

    const exposeDevTokens = process.env.EXPOSE_DEV_AUTH_TOKENS === 'true';
    if (!emailSent && exposeDevTokens) {
      console.log(`[DEV] Verification URL for user ${userId}: ${verificationUrl}`);
    }

    return { token, emailSent };
  }

  async verifyEmail(token: string): Promise<void> {
    try {
      const payload = this.jwtService.verify(token);
      if (payload.type !== 'email_verification') throw new Error();

      const user = await this.userRepository.findOne({ where: { id: payload.sub } });
      if (!user) throw new NotFoundException('User not found');

      user.email_verified = true;
      await this.userRepository.save(user);
    } catch {
      throw new UnauthorizedException('Invalid verification token');
    }
  }

  // Password reset
  async sendPasswordResetEmail(email: string): Promise<{ resetUrl: string; emailSent: boolean }> {
    const user = await this.userRepository.findOne({ where: { email } });
    // Don't reveal if email exists — return same shape regardless
    if (!user) {
      return { resetUrl: '', emailSent: false };
    }

    const token = this.jwtService.sign({ sub: user.id, type: 'password_reset' }, { expiresIn: '1h' });
    const resetUrl = `${this.frontendUrl}/reset-password?token=${token}`;

    const emailSent = await this.sendEmail({
      to: email,
      subject: 'Reset your password',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #0f766e;">Reset your password</h2>
          <p>We received a request to reset your password. This link expires in 1 hour.</p>
          <p style="margin: 24px 0;">
            <a href="${resetUrl}" style="background: #0f766e; color: #fff; padding: 12px 22px; border-radius: 8px; text-decoration: none; display: inline-block;">Reset password</a>
          </p>
          <p><a href="${resetUrl}">${resetUrl}</a></p>
        </div>
      `,
    });

    if (!emailSent) {
      console.log(`[DEV] Password reset URL for ${email}: ${resetUrl}`);
    }
    return { resetUrl, emailSent };
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    try {
      const payload = this.jwtService.verify(token);
      if (payload.type !== 'password_reset') throw new Error();

      const user = await this.userRepository.findOne({ where: { id: payload.sub } });
      if (!user) throw new NotFoundException('User not found');

      user.password_hash = await bcrypt.hash(newPassword, 10);
      await this.userRepository.save(user);
    } catch {
      throw new UnauthorizedException('Invalid reset token');
    }
  }
}