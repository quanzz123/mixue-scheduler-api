import { Module } from '@nestjs/common';
import { SchedulerModule } from '../../core/scheduler';
import { SchedulesController } from './controllers';
import { SchedulesRepository } from './repositories';
import {
  SchedulesAutoGeneratorService,
  SchedulesExcelService,
  SchedulesService,
} from './services';

@Module({
  imports: [SchedulerModule],
  controllers: [SchedulesController],
  providers: [
    SchedulesService,
    SchedulesAutoGeneratorService,
    SchedulesExcelService,
    SchedulesRepository,
  ],
  exports: [SchedulesService],
})
export class SchedulesModule {}
