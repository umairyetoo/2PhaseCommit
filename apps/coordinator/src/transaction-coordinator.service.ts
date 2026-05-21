import { Injectable, Logger, Inject } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ClientProxy } from '@nestjs/microservices';
import { PlaceOrderDto } from './dto/place-order.dto';
import { firstValueFrom } from 'rxjs';

export interface TransactionResult {
  transactionId: string;
  phase1: {
    orderService: 'READY' | 'ABORT';
    paymentService: 'READY' | 'ABORT';
  };
  phase2: 'COMMITTED' | 'ROLLED_BACK';
  order: Record<string, any> | null;
  payment: Record<string, any> | null;
}

@Injectable()
export class TransactionCoordinator {
  private readonly logger = new Logger(TransactionCoordinator.name);

  constructor(
    @Inject('ORDER_SERVICE') private readonly orderClient: ClientProxy,
    @Inject('PAYMENT_SERVICE') private readonly paymentClient: ClientProxy,
  ) {}

  async executeTransaction(dto: PlaceOrderDto): Promise<TransactionResult> {
    const transactionId = randomUUID();
    const { userId, amount, simulateFailure } = dto;

    this.logger.log(`━━━ Starting 2PC Transaction: ${transactionId} ━━━`);

    const phase1 = await this.prepare(transactionId, userId, amount, simulateFailure);
    const allReady = phase1.orderService === 'READY' && phase1.paymentService === 'READY';

    let phase2: 'COMMITTED' | 'ROLLED_BACK';

    if (allReady) {
      await this.commit(transactionId);
      phase2 = 'COMMITTED';
    } else {
      await this.rollback(transactionId);
      phase2 = 'ROLLED_BACK';
    }

    // Build Response (Request final states)
    const [order, payment] = await Promise.all([
      firstValueFrom(this.orderClient.send({ cmd: 'find_order' }, transactionId)),
      firstValueFrom(this.paymentClient.send({ cmd: 'find_payment' }, transactionId)),
    ]);

    this.logger.log(`━━━ Transaction ${transactionId} finished: ${phase2} ━━━`);
    return { transactionId, phase1, phase2, order, payment };
  }

  private async prepare(transactionId: string, userId: string, amount: number, simulateFailure?: 'order' | 'payment' | null) {
    this.logger.log(`[PHASE 1] Sending PREPARE via RabbitMQ`);

    const [orderVote, paymentVote] = await Promise.all([
      firstValueFrom(this.orderClient.send({ cmd: 'prepare' }, { transactionId, userId, amount, simulateAbort: simulateFailure === 'order' })),
      firstValueFrom(this.paymentClient.send({ cmd: 'prepare' }, { transactionId, orderId: transactionId, amount, simulateAbort: simulateFailure === 'payment' }))
    ]);

    this.logger.log(`[PHASE 1] Votes — Order: ${orderVote}, Payment: ${paymentVote}`);
    return { orderService: orderVote, paymentService: paymentVote };
  }

  private async commit(transactionId: string): Promise<void> {
    this.logger.log(`[PHASE 2] Decision: COMMIT — broadcasting to RMQ`);
    this.orderClient.emit({ cmd: 'commit' }, transactionId);
    this.paymentClient.emit({ cmd: 'commit' }, transactionId);
  }

  private async rollback(transactionId: string): Promise<void> {
    this.logger.warn(`[PHASE 2] Decision: ROLLBACK — broadcasting to RMQ`);
    this.orderClient.emit({ cmd: 'rollback' }, transactionId);
    this.paymentClient.emit({ cmd: 'rollback' }, transactionId);
  }
}
