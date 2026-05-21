import { Controller, Logger } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { UserService } from './user.service';
import { CreateUserDto } from './dto/create-user.dto';

@Controller()
export class UserController {
  private readonly logger = new Logger('UserRabbitMQ');
  constructor(private readonly userService: UserService) {}

  @MessagePattern({ cmd: 'create_user' })
  async create(@Payload() dto: CreateUserDto) {
    this.logger.log(`Received RPC request to create user: ${dto.name}`);
    return this.userService.create(dto);
  }

  @MessagePattern({ cmd: 'find_user' })
  async findOne(@Payload() id: string) {
    this.logger.log(`Received RPC request to find user: ${id}`);
    return this.userService.findOne(id);
  }
}
