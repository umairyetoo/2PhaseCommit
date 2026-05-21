/**
 * APPLICATION ENTRY POINT
 * Bootstraps the NestJS application with global validation enabled.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');

  // Enable global DTO validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,            // Strip unknown properties
      forbidNonWhitelisted: true, // Throw on unknown properties
      transform: true,            // Auto-transform payloads to DTO instances
    }),
  );

  // Setup Swagger API Documentation
  const config = new DocumentBuilder()
    .setTitle('Two-Phase Commit API')
    .setDescription(`
The 2PC distributed transaction demonstration API.

### How to Test the 2PC Flow

**1. Create a User**
- Head to the Users section and use the POST /users endpoint to create a user.
- Copy the generated id from the response.

**2. Happy Path (Both Services Commit)**
- Navigate to the Orders section and use the POST /orders/place endpoint.
- Provide the userId you copied and an amount.
- **Important:** Make sure to completely remove the \`simulateFailure\` field from the request body JSON.
- Execute to see a successfully COMMITTED transaction.

**3. Failure Path (Simulate Failure)**
- In the same POST /orders/place endpoint, add \`"simulateFailure": "payment"\` or \`"simulateFailure": "order"\` back to the request body.
- Execute to witness the ROLLED_BACK state because a service intentionally failed the prepare phase.
`)
    .setVersion('1.0')
    .addTag('2PC')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  const port = process.env.PORT ?? 3001;
  await app.listen(port);
  logger.log(`🚀 Application running on http://localhost:${port}`);
}
bootstrap();
