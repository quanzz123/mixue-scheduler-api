import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ShiftRequirementItemDto,
  ShiftRequirementResponseDto,
  SyncShiftRequirementsDto,
} from '../dto';
import { StoreShiftRequirementsRepository, StoresRepository } from '../repositories';

@Injectable()
export class StoreShiftRequirementsService {
  constructor(
    private readonly storesRepository: StoresRepository,
    private readonly shiftRequirementsRepository: StoreShiftRequirementsRepository,
  ) {}

  async findAll(storeId: string): Promise<ShiftRequirementResponseDto[]> {
    await this.ensureStoreExists(storeId);
    return this.shiftRequirementsRepository.findByStoreId(storeId);
  }

  async upsert(
    storeId: string,
    dto: ShiftRequirementItemDto,
  ): Promise<ShiftRequirementResponseDto> {
    await this.ensureStoreExists(storeId);
    return this.shiftRequirementsRepository.upsert(storeId, dto);
  }

  async sync(
    storeId: string,
    dto: SyncShiftRequirementsDto,
  ): Promise<ShiftRequirementResponseDto[]> {
    await this.ensureStoreExists(storeId);

    const keys = dto.items.map((item) => `${item.dayOfWeek}-${item.period}`);
    if (new Set(keys).size !== keys.length) {
      throw new BadRequestException('Danh sách có cặp (dayOfWeek, period) bị trùng lặp');
    }

    return this.shiftRequirementsRepository.sync(storeId, dto.items);
  }

  async remove(storeId: string, requirementId: string): Promise<void> {
    await this.ensureStoreExists(storeId);
    const deleted = await this.shiftRequirementsRepository.deleteById(storeId, requirementId);
    if (!deleted) {
      throw new NotFoundException('Không tìm thấy cấu hình định mức ca tại cửa hàng này');
    }
  }

  private async ensureStoreExists(storeId: string): Promise<void> {
    const store = await this.storesRepository.findById(storeId);
    if (!store) {
      throw new NotFoundException('Cửa hàng không tồn tại');
    }
  }
}
