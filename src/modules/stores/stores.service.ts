import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AssignStaffBulkDto, AssignStaffDto, CreateStoreDto, QueryStoreDto, QueryStoreStaffDto, StoreResponseDto, StoreStaffResponseDto, SyncStoreStaffDto, UpdateStoreDto } from './dto';
import { StoresRepository, UserStoreWithUser, type StoreWithCount } from './stores.repository';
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
  // ================================UserStore================================================
  async getStaff(
    storeId: string,
    query: QueryStoreStaffDto,
  ): Promise<PaginatedResult<StoreStaffResponseDto>> {
    await this.findOne(storeId);

    const { items, total } = await this.storesRepository.findStaffByStoreId(storeId, query);
    return {
      items: items.map((item) => this.toStoreStaffResponse(item)),
      meta: {
        total,
        limit: query.limit,
        offset: query.offset,
      },
    };
  }

  async assignStaff(
    storeId: string,
    dto: AssignStaffBulkDto,
  ): Promise<StoreStaffResponseDto[]> {
    // 1. Kiểm tra cửa hàng tồn tại (404)
    await this.findOne(storeId);

    // 2. Kiểm tra danh sách gửi lên có bị trùng userId không (400)
    const userIds = dto.items.map((item) => item.userId);
    if (new Set(userIds).size !== userIds.length) {
      throw new BadRequestException('Danh sách nhân viên có userId bị trùng lặp');
    }

    // 3. Kiểm tra tất cả nhân viên đều tồn tại & đang hoạt động (404 / 400)
    const users = await this.storesRepository.findUsersByIds(userIds);
    if (users.length !== userIds.length) {
      throw new NotFoundException('Có nhân viên không tồn tại');
    }

    const hasInactive = users.some((user) => !user.isActive);
    if (hasInactive) {
      throw new BadRequestException('Có nhân viên đã ngừng hoạt động, không thể gán vào cửa hàng');
    }

    // 4. Kiểm tra có nhân viên nào đã thuộc cửa hàng này chưa (409)
    const existing = await this.storesRepository.findUserStores(storeId, userIds);
    if (existing.length > 0) {
      throw new ConflictException('Có nhân viên đã được phân công vào cửa hàng này');
    }

    // 5. Chuẩn hóa isPrimary mặc định false và lưu trong transaction
    const normalizedItems = dto.items.map((item) => ({
      userId: item.userId,
      isPrimary: item.isPrimary ?? false,
    }));

    const assignments = await this.storesRepository.assignStaff(storeId, normalizedItems);
    return assignments.map((assignment) => this.toStoreStaffResponse(assignment));
  }
  async syncStaff(
    storeId: string,
    dto: SyncStoreStaffDto,
  ): Promise<StoreStaffResponseDto[]> {
    // 1. Kiểm tra cửa hàng tồn tại (404)
    await this.findOne(storeId);

    // 2. Nếu gửi mảng rỗng -> gỡ toàn bộ nhân viên khỏi cửa hàng
    if (dto.items.length === 0) {
      await this.storesRepository.syncStaff(storeId, []);
      return [];
    }

    // 3. Kiểm tra trùng lặp, tồn tại và trạng thái isActive
    const userIds = dto.items.map((item) => item.userId);
    await this.validateStaffUsers(userIds);

    // 4. Chuẩn hóa và đồng bộ trong transaction
    const normalizedItems = dto.items.map((item) => ({
      userId: item.userId,
      isPrimary: item.isPrimary ?? false,
    }));

    const assignments = await this.storesRepository.syncStaff(storeId, normalizedItems);
    return assignments.map((assignment) => this.toStoreStaffResponse(assignment));
  }
  // ==========================helper================================================
  private toStoreResponse(store: StoreWithCount): StoreResponseDto {
    const { _count, ...rest } = store;
    return {
      ...rest,
      staffCount: _count.userStores,
    };
  }
  private toStoreStaffResponse(assignment: UserStoreWithUser): StoreStaffResponseDto {
    const { user, isPrimary } = assignment;
    return {
      userId: user.id,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      maxHoursPerWeek: user.maxHoursPerWeek,
      isActive: user.isActive,
      isPrimary,
    };
  }
  private async validateStaffUsers(userIds: string[]): Promise<void> {
    if (new Set(userIds).size !== userIds.length) {
      throw new BadRequestException('Danh sách nhân viên có userId bị trùng lặp');
    }

    const users = await this.storesRepository.findUsersByIds(userIds);
    if (users.length !== userIds.length) {
      throw new NotFoundException('Có nhân viên không tồn tại');
    }

    if (users.some((user) => !user.isActive)) {
      throw new BadRequestException('Có nhân viên đã ngừng hoạt động, không thể gán vào cửa hàng');
    }
  }
}
