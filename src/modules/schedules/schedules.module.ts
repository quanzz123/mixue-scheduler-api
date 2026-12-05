import { Module } from '@nestjs/common';
import { SchedulesController } from './controllers';
import { SchedulesRepository } from './repositories';
import { SchedulesAutoGeneratorService, SchedulesService } from './services';

@Module({
  controllers: [SchedulesController],
  providers: [
    SchedulesService,
    SchedulesAutoGeneratorService,
    SchedulesRepository,
  ],
  exports: [SchedulesService],
})
export class SchedulesModule {}
