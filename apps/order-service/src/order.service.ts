import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, QueryRunner } from 'typeorm';
import { Order } from './entities/order.entity';
import { OrderStatus } from './enums/order-status.enum';
import { TransactionParticipant } from './interfaces/transaction-participant.interface';

@Injectable()
export class OrderService implements TransactionParticipant {
  private readonly logger = new Logger(OrderService.name);
  
  // Natively caches the active HTTP RDBMS connection mid-transaction
  private activeTransactions = new Map<string, QueryRunner>();

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>, // Kept for standalone find queries
  ) {}

  async prepare(transactionId: string, userId: string, amount: number, simulateAbort = false): Promise<'READY' | 'ABORT'> {
    if (simulateAbort) {
      this.logger.warn(`[PREPARE] Simulating logic failure. Vote: ABORT`);
      return 'ABORT';
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    
    // Start the strict physical database lock
    await queryRunner.startTransaction();

    try {
      const order = queryRunner.manager.create(Order, {
        userId,
        amount,
        status: OrderStatus.PENDING,
        transactionId,
      });

      // Flushed to database memory block but natively invisible (uncommitted)
      await queryRunner.manager.save(order);
      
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
      await queryRunner.manager.update(Order, { transactionId }, { status: OrderStatus.COMMITTED });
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
      // Because we are explicitly rolling back the physical SQL query block here, anything saved in `prepare` instantly vanishes natively!
      // However, for audit-trailing, sometimes we want to persist the ROLLED_BACK row. 
      // We first revert the SQL block to wipe the initial save, physically re-open a query stream, and insert the rollback ticket explicitly.
      
      await queryRunner.rollbackTransaction();
      
      this.logger.log(`[ROLLBACK] RDBMS Transaction completely nullified.`);
      
      // Optional: Audit trail creation outside primary atom block
      await this.orderRepository.update({ transactionId }, { status: OrderStatus.ROLLED_BACK });

    } catch (error) {
      this.logger.error(`[ROLLBACK] Exception thrown while rolling back RDBMS transaction.`);
    } finally {
      await queryRunner.release();
      this.activeTransactions.delete(transactionId);
    }
  }

  async findByTransactionId(transactionId: string): Promise<Order | null> {
    // A standard, standalone read outside of the QueryRunner sequence
    return this.orderRepository.findOneBy({ transactionId });
  }
}
