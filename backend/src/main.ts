import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  if (!process.env.JWT_ACCESS_SECRET || process.env.JWT_ACCESS_SECRET.length < 32) {
    throw new Error('JWT_ACCESS_SECRET must be configured with at least 32 random characters.');
  }
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL must be configured for the Supabase PostgreSQL database.');
  }
  const app = await NestFactory.create(AppModule);
  const allowedOrigins = new Set(
    (process.env.CORS_ORIGIN || '').split(',').map((origin) => origin.trim()).filter(Boolean),
  );
  if (process.env.NODE_ENV !== 'production') {
    allowedOrigins.add('http://localhost:5173');
    allowedOrigins.add('http://127.0.0.1:5173');
    allowedOrigins.add('http://localhost:8081');
    allowedOrigins.add('http://127.0.0.1:8081');
    const codespaceName = process.env.CODESPACE_NAME;
    const forwardingDomain = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN || 'app.github.dev';
    if (codespaceName) {
      allowedOrigins.add(`https://${codespaceName}-8081.${forwardingDomain}`);
    }
  }
  app.enableCors({
    origin: [...allowedOrigins],
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['X-View-Once-Consumed'],
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  const config = new DocumentBuilder()
    .setTitle('EKUSA API')
    .setDescription('EKUSA student community platform API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));

  await app.listen(Number(process.env.PORT || 3002), '0.0.0.0');
}
bootstrap();
