import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ValidationPipe } from '@nestjs/common';
import * as cookieParser from 'cookie-parser';
import { keys } from './configs/keys';
import { AllExceptionsFilter } from './AllExceptionsFilter';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
// import * as express from 'express';

async function bootstrap() {
  // NestJS app
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  // ⚡ CRITICAL: Enable shutdown hooks to properly close DB connections
  // Without this, connections may remain open when the app restarts
  app.enableShutdownHooks();

  app.useGlobalPipes(new ValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.use(cookieParser());
  app.enableCors({
    origin: [
      keys.frontendUrl,
      keys.adminFrontendUrl,
      keys.devFrontendUrl,
      keys.gptGuestUrl,
      keys.devWebUrl,
      keys.groundedOpsDevUrl,
    ], // Next.js app origin
    credentials: true, // Allow cookies to be sent
  });

  app.useStaticAssets(join(__dirname, '..', 'public'), {
    prefix: '/public/',
  });

  // Swagger
  const config = new DocumentBuilder()
    .setTitle('Hyatus API')
    .setDescription(
      'The Hyatus API is a RESTful API that allows to manage listing.',
    )
    .addBearerAuth()
    .setVersion('1.0')
    .addServer(keys.baseUrl)
    .build();
  const documentFactory = () => SwaggerModule.createDocument(app, config);

  // Swagger UI
  SwaggerModule.setup('api', app, documentFactory);

  await app.listen(keys.port);
}
bootstrap();
