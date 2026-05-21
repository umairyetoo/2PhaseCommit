import { Module } from '@nestjs/common';
import { CoordinatorModule } from './coordinator.module';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { UserProxyController } from './user-proxy.controller';

@Module({
  imports: [
    CoordinatorModule,
    ClientsModule.register([
      {
        name: 'USER_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [process.env.RABBITMQ_URL as string],
          queue: 'user_queue',
          queueOptions: { durable: false },
        },
      },
    ]),
  ],
  controllers: [UserProxyController],
})
export class AppModule { }