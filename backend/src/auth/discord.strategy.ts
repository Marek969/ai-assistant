import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-discord';
import { AuthService } from './auth.service';

@Injectable()
export class DiscordStrategy extends PassportStrategy(Strategy, 'discord') {
  constructor(private authService: AuthService) {
    super({
      clientID: process.env.DISCORD_CLIENT_ID,
      clientSecret: process.env.DISCORD_CLIENT_SECRET,
      callbackURL: `${process.env.BACKEND_URL || 'http://localhost:3001'}/auth/discord/callback`,
      scope: ['identify', 'email'],
    } as any);
  }

  async validate(accessToken: string, refreshToken: string, profile: any, done: any): Promise<any> {
    // Normalize Discord profile so oauthLogin can use profile.emails[0].value
    const normalized = { ...profile, emails: [{ value: profile.email }] };
    const user = await this.authService.oauthLogin(normalized, 'discord');
    done(null, user);
  }
}
