import { Module } from '@nestjs/common';
import { StoreShiftRequirementsController, StoresController } from './controllers';
import { StoreShiftRequirementsRepository, StoresRepository } from './repositories';
import { StoreShiftRequirementsService, StoresService } from './services';

@Module({
  controllers: [StoresController, StoreShiftRequirementsController],
  providers: [
    StoresService,
    StoresRepository,
    StoreShiftRequirementsService,
    StoreShiftRequirementsRepository,
  ],
  exports: [StoresService, StoreShiftRequirementsService],
})
export class StoresModule {}
