import { ApiProperty } from '@nestjs/swagger';

export class PlaceOrderDto {
  @ApiProperty({ description: 'The UUID of the user placing the order' })
  userId: string;

  @ApiProperty({ description: 'The cost of the order' })
  amount: number;

  @ApiProperty({
    description: 'Special test flag forcing the target service to ABORT.',
    required: false,
    enum: ['payment', 'order']
  })
  simulateFailure?: 'payment' | 'order';
}
