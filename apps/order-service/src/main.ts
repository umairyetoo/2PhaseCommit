import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { OrderModule } from './order.module';
import { Logger } from '@nestjs/common';

async function bootstrap() {
  const logger = new Logger('OrderMicroservice');
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(OrderModule, {
    transport: Transport.RMQ,
    options: {
      urls: [process.env.RABBITMQ_URL as string],
      queue: 'order_queue',
      queueOptions: {
        durable: false
      },
    },
  });
  await app.listen();
  logger.log('📦 Order Microservice is listening via RabbitMQ');
}
bootstrap();
