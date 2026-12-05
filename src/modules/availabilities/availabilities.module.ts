import { Module } from '@nestjs/common';
import { AvailabilitiesController } from './availabilities.controller';
import { AvailabilitiesRepository } from './availabilities.repository';
import { AvailabilitiesExcelService, AvailabilitiesService } from './services';

@Module({
  controllers: [AvailabilitiesController],
  providers: [
    AvailabilitiesService,
    AvailabilitiesRepository,
    AvailabilitiesExcelService,
  ],
  exports: [AvailabilitiesService],
})
export class AvailabilitiesModule {}
