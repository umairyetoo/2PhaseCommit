import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { UserModule } from './user.module';
import { Logger } from '@nestjs/common';

async function bootstrap() {
  const logger = new Logger('UserMicroservice');
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(UserModule, {
    transport: Transport.RMQ,
    options: {
      urls: [process.env.RABBITMQ_URL as string],
      queue: 'user_queue',
      queueOptions: {
        durable: false
      },
    },
  });
  await app.listen();
  logger.log('👤 User Microservice is listening via RabbitMQ');
}
bootstrap();
