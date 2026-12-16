import { type INestApplication, ValidationPipe } from '@nestjs/common';
import compression from 'compression';
import { validateEnv } from './config/env';

/** Settings shared by the running API and the tests. */
export function setupApp(app: INestApplication): void {
  app.setGlobalPrefix('v1');
  // The register is a few thousand records; compressed it is a fraction of the size.
  app.use(compression());
  // Downloads name the file in Content-Disposition; the browser apps read it, so it is exposed.
  app.enableCors({ origin: validateEnv(process.env).CORS_ORIGINS, exposedHeaders: ['Content-Disposition'] });
  // Every request body is checked against its class: unknown fields are refused, values converted to their types.
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
}
