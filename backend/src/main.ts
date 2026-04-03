import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import rateLimit from 'express-rate-limit';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  
  // Enable CORS
  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
  });

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  // General API rate limit: keep broad protection without blocking normal test sessions.
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 500,
      message: 'Too many requests from this IP, please try again later.',
    }),
  );

  // Auth limiter: 10 attempts / 15 minutes
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Too many authentication attempts. Please try again later.',
  });
  app.use('/auth/login', authLimiter);
  app.use('/auth/register', authLimiter);
  app.use('/auth/forgot-password', authLimiter);

  // AI generation limiter: 5 requests / 1 minute
  const aiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 5,
    message: 'Too many AI insight requests. Please wait and try again.',
  });
  app.use('/ai/generate-insight', aiLimiter);

  const assistantLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 15,
    message: 'Too many assistant requests. Please slow down and try again.',
  });
  app.use('/assistant/chat', assistantLimiter);

  // Snapshot/progress update limiter: protect write endpoints without throttling reads.
  const updateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 8,
    message: 'Too many update requests. Please wait before updating again.',
    skip: (req) => req.method === 'GET',
  });
  app.use('/analytics/snapshot', updateLimiter);
  app.use('/health/profile', updateLimiter);

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
