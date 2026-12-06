import { Module } from '@nestjs/common';
import { ScheduleEngine } from './schedule.engine';

@Module({
  providers: [ScheduleEngine],
  exports: [ScheduleEngine],
})
export class SchedulerModule {}
