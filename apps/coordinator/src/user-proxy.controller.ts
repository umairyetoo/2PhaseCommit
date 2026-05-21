import { Controller, Post, Get, Param, Body, Inject } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { CreateUserDto } from './dto/create-user.dto';
import { firstValueFrom } from 'rxjs';

@ApiTags('Users')
@Controller('users')
export class UserProxyController {
  constructor(@Inject('USER_SERVICE') private readonly userClient: ClientProxy) {}

  @Post()
  @ApiOperation({ summary: 'Create a new user via API Gateway (RPC to microservice)' })
  @ApiResponse({ status: 201, description: 'The user has been successfully created.' })
  async create(@Body() dto: CreateUserDto) {
    return await firstValueFrom(this.userClient.send({ cmd: 'create_user' }, dto));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a user by ID' })
  @ApiResponse({ status: 200, description: 'Returns the user information if found.' })
  async findOne(@Param('id') id: string) {
    return await firstValueFrom(this.userClient.send({ cmd: 'find_user' }, id));
  }
}
