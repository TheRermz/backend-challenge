import { Module } from '@nestjs/common';
import { WageringController } from './presentation/wagering.controller';

@Module({
  controllers: [WageringController],
})
export class WageringModule {}
