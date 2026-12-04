import { ConflictException, Injectable } from '@nestjs/common';
import { CreateStoreDto, StoreResponseDto, UpdateStoreDto } from './dto';
import { StoresRepository, type StoreWithCount } from './stores.repository';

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

  findAll() {
    return `This action returns all stores`;
  }

  findOne(id: number) {
    return `This action returns a #${id} store`;
  }

  update(id: number, updateStoreDto: UpdateStoreDto) {
    return `This action updates a #${id} store`;
  }

  remove(id: number) {
    return `This action removes a #${id} store`;
  }

  private toStoreResponse(store: StoreWithCount): StoreResponseDto {
    const { _count, ...rest } = store;
    return {
      ...rest,
      staffCount: _count.userStores,
    };
  }
}
