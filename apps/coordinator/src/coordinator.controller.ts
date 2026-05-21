/**
 * COORDINATOR CONTROLLER
 * The REST API entry point for the Two-Phase Commit flow.
 * Receives order placement requests and delegates to the TransactionCoordinator.
 */
import { Controller, Post, Body } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { TransactionCoordinator } from './transaction-coordinator.service';
import { PlaceOrderDto } from './dto/place-order.dto';

@ApiTags('Orders')
@Controller('orders')
export class CoordinatorController {
  constructor(private readonly coordinator: TransactionCoordinator) {}

  @Post('place')
  @ApiOperation({ summary: 'Place an order using 2PC protocol' })
  @ApiResponse({ status: 201, description: 'The transaction result containing either a COMMITTED or ROLLED_BACK state alongside details.' })
  placeOrder(@Body() dto: PlaceOrderDto) {
    return this.coordinator.executeTransaction(dto);
  }
}
