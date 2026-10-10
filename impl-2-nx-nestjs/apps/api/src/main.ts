import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app/app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  // Health endpoints stay at the root; everything else lives under /api.
  app.setGlobalPrefix('api', { exclude: ['healthz', 'readyz'] });
  const port = process.env.PORT || 3000;
  await app.listen(port);
  Logger.log(`API listening on http://localhost:${port}`);
}

bootstrap();
