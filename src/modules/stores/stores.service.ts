import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateStoreDto, QueryStoreDto, StoreResponseDto, UpdateStoreDto } from './dto';
import { StoresRepository, type StoreWithCount } from './stores.repository';
import { PaginatedResult } from '../../common/dto';
import { threadCpuUsage } from 'process';

@Injectable()
export class StoresService {
  constructor(private readonly storesRepository: StoresRepository) { }

  // ======================create=======================================
  async create(dto: CreateStoreDto): Promise<StoreResponseDto> {
    const existing = await this.storesRepository.findByName(dto.name);
    if (existing) {
      throw new ConflictException('Tên cửa hàng đã tồn tại');
    }

    const store = await this.storesRepository.create({
      name: dto.name,
      address: dto.address,
      staffPerShift: dto.staffPerShift,
    });

    return this.toStoreResponse(store);
  }

  async findAll(query: QueryStoreDto): Promise<PaginatedResult<StoreResponseDto>> {
    const { items, total } = await this.storesRepository.findAll(query);
    return {
      items: items.map((store) => this.toStoreResponse(store)),
      meta: {
        total,
        limit: query.limit,
        offset: query.offset,
      },
    }
  }

  async findOne(id: string): Promise<StoreResponseDto> {
    const store = await this.storesRepository.findById(id);
    if (!store) {
      throw new NotFoundException('Của hàng không tồn tại');
    }
    return this.toStoreResponse(store);
  }

  async update(id: string, updateStoreDto: UpdateStoreDto) {
    await this.findOne(id);
    if (updateStoreDto.name) {
      const existing = await this.storesRepository.findByName(updateStoreDto.name, id);
      if (existing) {
        throw new ConflictException('Tên cửa hàng đã tồn tại');
      }
    }

    const store = await this.storesRepository.update(id, updateStoreDto);
    return this.toStoreResponse(store);
  }

  async remove(id: string): Promise<StoreResponseDto> {
    await this.findOne(id);
    const store = await this.storesRepository.delete(id);
    return this.toStoreResponse(store);
  }

  private toStoreResponse(store: StoreWithCount): StoreResponseDto {
    const { _count, ...rest } = store;
    return {
      ...rest,
      staffCount: _count.userStores,
    };
  }
}
