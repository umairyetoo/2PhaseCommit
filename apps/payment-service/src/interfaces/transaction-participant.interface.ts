export interface TransactionParticipant {
  prepare(transactionId: string, ...args: any[]): Promise<'READY' | 'ABORT'>;
  commit(transactionId: string): Promise<void>;
  rollback(transactionId: string): Promise<void>;
}
