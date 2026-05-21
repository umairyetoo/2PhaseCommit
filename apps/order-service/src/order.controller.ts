import { Controller, Logger } from '@nestjs/common';
import { MessagePattern, EventPattern, Payload } from '@nestjs/microservices';
import { OrderService } from './order.service';
import { OrderStatus } from './enums/order-status.enum';

@Controller()
export class OrderController {
  private readonly logger = new Logger('OrderRabbitMQ');
  constructor(private readonly orderService: OrderService) {}

  @MessagePattern({ cmd: 'prepare' })
  async prepare(@Payload() data: { transactionId: string, userId: string, amount: number, simulateAbort: boolean }) {
    this.logger.log(`Received PREPARE for transaction: ${data.transactionId}`);
    return this.orderService.prepare(data.transactionId, data.userId, data.amount, data.simulateAbort);
  }

  @EventPattern({ cmd: 'commit' })
  async commit(@Payload() transactionId: string) {
    this.logger.log(`Received COMMIT event for transaction: ${transactionId}`);
    await this.orderService.commit(transactionId);
  }

  @EventPattern({ cmd: 'rollback' })
  async rollback(@Payload() transactionId: string) {
    this.logger.log(`Received ROLLBACK event for transaction: ${transactionId}`);
    await this.orderService.rollback(transactionId);
  }

  @MessagePattern({ cmd: 'find_order' })
  async findOrder(@Payload() transactionId: string) {
    return this.orderService.findByTransactionId(transactionId);
  }
}
