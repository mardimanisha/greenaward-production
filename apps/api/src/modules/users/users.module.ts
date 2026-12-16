import { Module } from '@nestjs/common';
import { Authenticators } from '../../auth/authenticators';
import { StaffAccessController, UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({ controllers: [UsersController, StaffAccessController], providers: [UsersService, Authenticators] })
export class UsersModule {}
