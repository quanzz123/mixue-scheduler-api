import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import {
  CreateUserDto,
  QueryAllUsersDto,
  QueryUserDto,
  ResetPasswordDto,
  UpdateUserDto,
  UserResponseDto,
} from './dto';
import { UsersRepository, type UserWithStores } from './users.repository';
import { PaginatedResult } from '../../common/dto';

@Injectable()
export class UsersService {
  constructor(private readonly usersRepository: UsersRepository) { }
  // ======================create=======================================
  async create(dto: CreateUserDto): Promise<UserResponseDto> {
    const existing = await this.usersRepository.findByPhone(dto.phone);
    if (existing) {
      throw new ConflictException('Số điện thoại đã được sử dụng');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const user = await this.usersRepository.create({
      fullName: dto.fullName,
      phone: dto.phone,
      password: hashedPassword,
      role: dto.role,
      maxHoursPerWeek: dto.maxHoursPerWeek,
      isActive: dto.isActive,
    });

    return this.toUserResponse(user);
  }
  // ======================read=======================================
  async findAll(query: QueryUserDto): Promise<PaginatedResult<UserResponseDto>> {
    const { items, total } = await this.usersRepository.findAll(query);

    return {
      items: items.map((user) => this.toUserResponse(user)),
      meta: {
        total,
        limit: query.limit,
        offset: query.offset,
      },
    };
  }

  async findAllWithoutPagination(query: QueryAllUsersDto): Promise<UserResponseDto[]> {
    const items = await this.usersRepository.findAllWithoutPagination(query);
    return items.map((user) => this.toUserResponse(user));
  }

  async findOne(id: string): Promise<UserResponseDto> {
    const user = await this.usersRepository.findById(id);
    if (!user) {
      throw new NotFoundException('Nhân viên không tồn tại');
    }

    return this.toUserResponse(user);
  }

  async resetPassword(id: string, dto: ResetPasswordDto): Promise<UserResponseDto> {
    await this.findOne(id);

    const hashedPassword = await bcrypt.hash(dto.newPassword, 10);
    const user = await this.usersRepository.update(id, {
      password: hashedPassword,
      tokenVersion: { increment: 1 },
    });

    return this.toUserResponse(user);
  }
  // ======================update=======================================
  async update(id: string, dto: UpdateUserDto): Promise<UserResponseDto> {
    await this.findOne(id);

    if (dto.phone) {
      const duplicate = await this.usersRepository.findByPhone(dto.phone, id);
      if (duplicate) {
        throw new ConflictException('Số điện thoại đã được sử dụng');
      }
    }

    const user = await this.usersRepository.update(id, dto);
    return this.toUserResponse(user);
  }

  async activate(id: string): Promise<UserResponseDto> {
    return this.setActiveStatus(id, true);
  }

  async deactivate(id: string, currentUserId: string): Promise<UserResponseDto> {
    if (id === currentUserId) {
      throw new BadRequestException('Không thể tự khóa tài khoản của chính mình');
    }
    return this.setActiveStatus(id, false);
  }
  // ======================delete=======================================
  async remove(id: string): Promise<UserResponseDto> {
    await this.findOne(id);
    const user = await this.usersRepository.delete(id);
    return this.toUserResponse(user);
  }
  // ======================helper=======================================
  private toUserResponse(user: UserWithStores): UserResponseDto {
    const { userStores, ...rest } = user;
    return {
      ...rest,
      stores: userStores.map((us) => ({
        storeId: us.storeId,
        storeName: us.store.name,
        isPrimary: us.isPrimary,
      })),
    };
  }

  private async setActiveStatus(id: string, isActive: boolean): Promise<UserResponseDto> {
    await this.findOne(id);
    const user = await this.usersRepository.update(id, { isActive });
    return this.toUserResponse(user);
  }
}
