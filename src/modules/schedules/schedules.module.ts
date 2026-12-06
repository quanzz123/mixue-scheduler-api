import { Module } from '@nestjs/common';
import { SchedulerModule } from '../../core/scheduler';
import { SchedulesController } from './controllers';
import { SchedulesRepository } from './repositories';
import { SchedulesAutoGeneratorService, SchedulesService } from './services';

@Module({
  imports: [SchedulerModule],
  controllers: [SchedulesController],
  providers: [
    SchedulesService,
    SchedulesAutoGeneratorService,
    SchedulesRepository,
  ],
  exports: [SchedulesService],
})
export class SchedulesModule {}
