import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  const rawPort = process.env.PORT;
  if (!rawPort) {
    throw new Error('Missing required environment variable: PORT');
  }
  const port = Number(rawPort);
  if (Number.isNaN(port)) {
    throw new Error('Environment variable PORT must be a number');
  }
  await app.listen(port);
}
bootstrap();
