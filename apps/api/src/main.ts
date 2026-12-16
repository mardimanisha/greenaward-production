import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { validateEnv } from './config/env';
import { setupApp } from './setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  setupApp(app);
  const { PORT } = validateEnv(process.env);
  await app.listen(PORT);
  new Logger('API').log(`Listening on http://localhost:${PORT}/v1`);
}

void bootstrap();
