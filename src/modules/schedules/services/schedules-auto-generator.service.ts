import { Injectable } from '@nestjs/common';
import { SchedulesRepository } from '../repositories';

@Injectable()
export class SchedulesAutoGeneratorService {
  constructor(private readonly schedulesRepository: SchedulesRepository) {}

  autoGenerate() {
    return 'TODO: autoGenerate schedules';
  }
}
