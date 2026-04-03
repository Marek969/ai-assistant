import { Controller, Post, Body, UseGuards, Get, Req, Res, Query } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import type { Response } from 'express';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyTokenDto } from './dto/verify-token.dto';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register')
  async register(@Body() body: RegisterDto) {
    try {
      return await this.authService.register(body.email, body.password);
    } catch (error) {
      throw error;
    }
  }

  @Post('login')
  async login(@Body() body: LoginDto) {
    return this.authService.login(body.email, body.password, body.token);
  }

  @Post('refresh')
  async refresh(@Body() body: { refresh_token: string }) {
    return this.authService.refreshToken(body.refresh_token);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async getProfile(@Req() req) {
    return req.user;
  }

  // 2FA
  @UseGuards(JwtAuthGuard)
  @Post('2fa/enable')
  async enable2FA(@Req() req) {
    return this.authService.enable2FA(req.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('2fa/verify')
  async verify2FA(@Req() req, @Body() body: VerifyTokenDto) {
    const isValid = await this.authService.verify2FA(req.user.id, body.token);
    return { valid: isValid };
  }

  @UseGuards(JwtAuthGuard)
  @Post('2fa/confirm')
  async confirm2FA(@Req() req, @Body() body: VerifyTokenDto) {
    await this.authService.confirm2FA(req.user.id, body.token);
    return { message: '2FA enabled' };
  }

  @UseGuards(JwtAuthGuard)
  @Post('2fa/disable')
  async disable2FA(@Req() req) {
    await this.authService.disable2FA(req.user.id);
    return { message: '2FA disabled' };
  }

  // Email verification
  @UseGuards(JwtAuthGuard)
  @Post('send-verification')
  async sendVerification(@Req() req) {
    const { token, emailSent } = await this.authService.sendVerificationEmail(req.user.id);
    return {
      message: emailSent ? 'Verification email sent.' : 'SMTP not configured — use the token to verify manually.',
      dev_verification_token: token,
    };
  }

  @Post('verify-email')
  async verifyEmail(@Body() body: VerifyTokenDto) {
    await this.authService.verifyEmail(body.token);
    return { message: 'Email verified' };
  }

  @Get('verify-email')
  async verifyEmailByLink(@Query('token') token: string, @Res() res: Response) {
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

    if (!token) {
      return res.redirect(`${frontendUrl}/?verification=missing`);
    }

    try {
      await this.authService.verifyEmail(token);
      return res.redirect(`${frontendUrl}/?verification=success`);
    } catch {
      return res.redirect(`${frontendUrl}/?verification=invalid`);
    }
  }

  // Password reset
  @Post('forgot-password')
  async forgotPassword(@Body() body: ForgotPasswordDto) {
    const { emailSent, resetUrl } = await this.authService.sendPasswordResetEmail(body.email);
    return {
      message: emailSent
        ? 'Password reset email sent. Check your inbox.'
        : 'SMTP not configured — use the link below to reset your password.',
      dev_reset_url: emailSent ? undefined : (resetUrl || undefined),
    };
  }

  @Post('reset-password')
  async resetPassword(@Body() body: ResetPasswordDto) {
    await this.authService.resetPassword(body.token, body.newPassword);
    return { message: 'Password reset successful' };
  }

  // OAuth routes
  @Get('discord')
  @UseGuards(AuthGuard('discord'))
  async discordAuth() {
    // Initiates Discord OAuth flow
  }

  @Get('discord/callback')
  @UseGuards(AuthGuard('discord'))
  async discordAuthCallback(@Req() req, @Res() res: Response) {
    const tokens = req.user;
    const redirectUrl = `${process.env.FRONTEND_URL}/auth/callback?access_token=${tokens.access_token}&refresh_token=${tokens.refresh_token}`;
    res.redirect(redirectUrl);
  }

  @Get('github')
  @UseGuards(AuthGuard('github'))
  async githubAuth() {
    // Initiates GitHub OAuth flow
  }

  @Get('github/callback')
  @UseGuards(AuthGuard('github'))
  async githubAuthCallback(@Req() req, @Res() res: Response) {
    const tokens = req.user;
    const redirectUrl = `${process.env.FRONTEND_URL}/auth/callback?access_token=${tokens.access_token}&refresh_token=${tokens.refresh_token}`;
    res.redirect(redirectUrl);
  }
}