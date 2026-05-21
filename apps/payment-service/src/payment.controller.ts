import { Controller, Logger } from '@nestjs/common';
import { MessagePattern, EventPattern, Payload } from '@nestjs/microservices';
import { PaymentService } from './payment.service';
import { PaymentStatus } from './enums/payment-status.enum';

@Controller()
export class PaymentController {
  private readonly logger = new Logger('PaymentRabbitMQ');
  constructor(private readonly paymentService: PaymentService) {}

  @MessagePattern({ cmd: 'prepare' })
  async prepare(@Payload() data: { transactionId: string, orderId: string, amount: number, simulateAbort: boolean }) {
    this.logger.log(`Received PREPARE for transaction: ${data.transactionId}`);
    return this.paymentService.prepare(data.transactionId, data.orderId, data.amount, data.simulateAbort);
  }

  @EventPattern({ cmd: 'commit' })
  async commit(@Payload() transactionId: string) {
    this.logger.log(`Received COMMIT event for transaction: ${transactionId}`);
    await this.paymentService.commit(transactionId);
  }

  @EventPattern({ cmd: 'rollback' })
  async rollback(@Payload() transactionId: string) {
    this.logger.log(`Received ROLLBACK event for transaction: ${transactionId}`);
    await this.paymentService.rollback(transactionId);
  }

  @MessagePattern({ cmd: 'find_payment' })
  async findPayment(@Payload() transactionId: string) {
    return this.paymentService.findByTransactionId(transactionId);
  }
}
