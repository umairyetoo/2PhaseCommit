import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';
import { PaymentStatus } from '../enums/payment-status.enum';

@Entity()
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  orderId: string;

  @Column('decimal')
  amount: number;

  @Column({
    type: 'varchar',
    enum: PaymentStatus,
    default: PaymentStatus.PENDING,
  })
  status: PaymentStatus;

  // The 2PC trace identifier
  @Column({ nullable: true })
  transactionId: string;
}
