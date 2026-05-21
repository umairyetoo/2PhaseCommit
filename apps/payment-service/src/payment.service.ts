import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, QueryRunner } from 'typeorm';
import { Payment } from './entities/payment.entity';
import { PaymentStatus } from './enums/payment-status.enum';
import { TransactionParticipant } from './interfaces/transaction-participant.interface';

@Injectable()
export class PaymentService implements TransactionParticipant {
  private readonly logger = new Logger(PaymentService.name);

  // Natively caches the active HTTP RDBMS connection mid-transaction
  private activeTransactions = new Map<string, QueryRunner>();

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>, 
  ) {}

  async prepare(transactionId: string, orderId: string, amount: number, simulateAbort = false): Promise<'READY' | 'ABORT'> {
    if (simulateAbort) {
      this.logger.warn(`[PREPARE] Simulating insufficient funds. Vote: ABORT`);
      return 'ABORT';
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    
    // Start the strict physical database lock
    await queryRunner.startTransaction();

    try {
      const payment = queryRunner.manager.create(Payment, {
        orderId,
        amount,
        status: PaymentStatus.PENDING,
        transactionId,
      });

      // Flushed to database memory block but natively invisible (uncommitted)
      await queryRunner.manager.save(payment);
      
      // Suspend native memory lock!
      this.activeTransactions.set(transactionId, queryRunner);
      this.logger.log(`[PREPARE] RDBMS lock acquired and suspended. Vote: READY`);
      return 'READY';

    } catch (error) {
      this.logger.error(`[PREPARE] Exception localized during transaction. Releasing lock.`);
      await queryRunner.rollbackTransaction();
      await queryRunner.release();
      return 'ABORT';
    }
  }

  async commit(transactionId: string): Promise<void> {
    const queryRunner = this.activeTransactions.get(transactionId);
    if (!queryRunner) {
      this.logger.error(`[COMMIT] Fatal Error: No active transaction locked for ${transactionId}`);
      return;
    }

    try {
      // Modify native row BEFORE commiting
      await queryRunner.manager.update(Payment, { transactionId }, { status: PaymentStatus.COMMITTED });
      await queryRunner.commitTransaction();
      this.logger.log(`[COMMIT] RDBMS Transaction safely finalized and persisted.`);
    } catch (error) {
      this.logger.error(`[COMMIT] Exception thrown while finalizing RDBMS transaction.`);
      await queryRunner.rollbackTransaction();
    } finally {
      // Critically release memory bounds
      await queryRunner.release();
      this.activeTransactions.delete(transactionId);
    }
  }

  async rollback(transactionId: string): Promise<void> {
    const queryRunner = this.activeTransactions.get(transactionId);
    if (!queryRunner) {
      this.logger.warn(`[ROLLBACK] No active transaction locked for ${transactionId} (Perhaps failed local prepare)`);
      return;
    }

    try {
      // Explicitly rolling back wipes the initial save physically!
      await queryRunner.rollbackTransaction();
      
      this.logger.log(`[ROLLBACK] RDBMS Transaction completely nullified.`);
      
      // Optional: Audit trail creation outside primary atom block
      await this.paymentRepository.update({ transactionId }, { status: PaymentStatus.ROLLED_BACK });

    } catch (error) {
      this.logger.error(`[ROLLBACK] Exception thrown while rolling back RDBMS transaction.`);
    } finally {
      await queryRunner.release();
      this.activeTransactions.delete(transactionId);
    }
  }

  async findByTransactionId(transactionId: string): Promise<Payment | null> {
    // A standard read outside of the QueryRunner sequence
    return this.paymentRepository.findOneBy({ transactionId });
  }
}
