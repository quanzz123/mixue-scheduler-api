import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { CreateUserDto } from './dto/create-user.dto';
import { QueryUserDto } from './dto/query-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { UsersRepository, type UserWithStores } from './users.repository';
import { PaginatedResult } from '../../common/dto';

@Injectable()
export class UsersService {
  constructor(private readonly usersRepository: UsersRepository) { }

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

  async findOne(id: string): Promise<UserResponseDto> {
    const user = await this.usersRepository.findById(id);
    if (!user) {
      throw new NotFoundException('Nhân viên không tồn tại');
    }

    return this.toUserResponse(user);
  }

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

  async remove(id: string): Promise<UserResponseDto> {
    await this.findOne(id);
    const user = await this.usersRepository.delete(id);
    return this.toUserResponse(user);
  }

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
}
