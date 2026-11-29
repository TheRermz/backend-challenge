import { Module } from '@nestjs/common';
import { WageringController } from './presentation/wagering.controller';
import { PendingReferenceWorkerService } from './infrastructure/pending-reference-worker.service';

@Module({
  controllers: [WageringController],
  providers: [PendingReferenceWorkerService],
})
export class WageringModule {}
