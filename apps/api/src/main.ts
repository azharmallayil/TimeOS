import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe, Logger, type LogLevel } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AppExceptionFilter } from './common/filters/app-exception.filter';
import { createApiRateLimitMiddleware } from './common/middleware/rate-limit.middleware';
import { assertProductionRuntimeConfig } from './common/security/encryption-key.helper';

async function bootstrap() {
  assertProductionRuntimeConfig(process.env);

  const isProduction = process.env.NODE_ENV === 'production';
  const logLevels: LogLevel[] = isProduction
    ? ['error', 'warn', 'log']
    : ['error', 'warn', 'log', 'debug'];

  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: logLevels,
    bodyParser: false,
  });

  app.enableShutdownHooks();
  app.set('trust proxy', 1);

  // Security headers, explicit body size caps, and sliding-window throttling
  app.use(helmet());
  app.useBodyParser('json', { limit: '10mb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '1mb' });
  app.use(
    createApiRateLimitMiddleware({
      maxRequests: Number(process.env.API_RATE_LIMIT_MAX_PER_MINUTE || 240),
      windowMs: Number(process.env.API_RATE_LIMIT_WINDOW_MS || 60_000),
    }),
  );

  const origins = (process.env.CORS_ORIGIN || 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: origins,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'x-organization-id', 'x-api-key'],
  });

  // Global error normalization & validation
  app.useGlobalFilters(new AppExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
    }),
  );

  // API prefix
  app.setGlobalPrefix('api/v1');

  // Swagger documentation (disabled by default in production unless explicitly enabled)
  if (!isProduction || process.env.ENABLE_SWAGGER === 'true') {
    const config = new DocumentBuilder()
      .setTitle('TimeOS API')
      .setDescription('Workforce Attendance & HR Platform API')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = Number(process.env.PORT || 4000);
  const host = process.env.HOST || '0.0.0.0';
  await app.listen(port, host);
  logger.log(`TimeOS API running on http://${host}:${port}`);
  if (!isProduction || process.env.ENABLE_SWAGGER === 'true') {
    logger.log(`Swagger docs at http://${host}:${port}/api/docs`);
  }
}

bootstrap();
