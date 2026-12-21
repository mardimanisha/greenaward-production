import { Module } from '@nestjs/common';
import { PublicRegisterController } from './public-register.controller';
import { RegisterController } from './register.controller';
import { RegisterService } from './register.service';
import { VesselsController } from './vessels.controller';

@Module({ controllers: [VesselsController, RegisterController, PublicRegisterController], providers: [RegisterService] })
export class RegisterModule {}
