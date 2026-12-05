import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PaginatedResult } from '../../../common/dto';
import { CreateAvailabilityDto } from '../dto/create-availability.dto';
import { UpdateAvailabilityDto } from '../dto/update-availability.dto';
import { AvailabilitiesExcelService } from './availabilities-excel.service';
import { AvailabilitiesRepository, type UserWithAvailabilities } from '../availabilities.repository';
import {
  AvailabilitiesFilterDto,
  ImportAvailabilitiesDto,
  ImportAvailabilitiesPreviewResponseDto,
  QueryAvailabilitiesDto,
  QueryUserAvailabilityDto,
  SyncAvailabilitiesDto,
  UserAvailabilityResponseDto,
} from '../dto';

@Injectable()
export class AvailabilitiesService {
  constructor(
    private readonly availabilitiesRepository: AvailabilitiesRepository,
    private readonly availabilitiesExcelService: AvailabilitiesExcelService,
  ) { }
  async create(
    userId: string,
    dto: CreateAvailabilityDto,
  ): Promise<UserAvailabilityResponseDto> {
    const { startDate, endDate } = this.parseDateRange(dto.startDate, dto.endDate, 31);

    for (const slot of dto.slots) {
      const workDate = new Date(slot.workDate);
      if (workDate < startDate || workDate > endDate) {
        throw new BadRequestException(
          `Ngày ${slot.workDate} nằm ngoài khoảng ${dto.startDate} - ${dto.endDate}`,
        );
      }
    }

    const records = dto.slots.map((slot) => ({
      userId,
      workDate: new Date(slot.workDate),
      period: slot.period,
    }));

    const [syncedUser] = await this.availabilitiesRepository.syncForUsers({
      userIds: [userId],
      startDate,
      endDate,
      records,
    });

    return this.toUserAvailabilityResponses([syncedUser])[0];
  }

  async findByUser(
    userId: string,
    query: QueryUserAvailabilityDto,
  ): Promise<UserAvailabilityResponseDto> {
    if ((query.startDate && !query.endDate) || (!query.startDate && query.endDate)) {
      throw new BadRequestException('Cần truyền đủ cả startDate và endDate');
    }

    const range =
      query.startDate && query.endDate
        ? this.parseDateRange(query.startDate, query.endDate)
        : undefined;

    const user = await this.availabilitiesRepository.findUserWithAvailabilitiesById(
      userId,
      range?.startDate,
      range?.endDate,
    );

    if (!user) {
      throw new NotFoundException('Nhân viên Part-time không tồn tại hoặc đã nghỉ việc');
    }

    return this.toUserAvailabilityResponses([user])[0];
  }

  async updateByUser(
    userId: string,
    dto: CreateAvailabilityDto,
  ): Promise<UserAvailabilityResponseDto> {
    const validUsers = await this.availabilitiesRepository.findValidPartTimeUserIds([userId]);
    if (validUsers.length === 0) {
      throw new NotFoundException('Nhân viên Part-time không tồn tại hoặc đã nghỉ việc');
    }

    return this.create(userId, dto);
  }
  async syncBulk(dto: SyncAvailabilitiesDto): Promise<UserAvailabilityResponseDto[]> {
    const { startDate, endDate } = this.parseDateRange(dto.startDate, dto.endDate);

    // Kiểm tra không trùng userId trong payload
    const userIds = dto.items.map((item) => item.userId);
    const uniqueUserIds = [...new Set(userIds)];
    if (uniqueUserIds.length !== userIds.length) {
      throw new BadRequestException('Danh sách items có userId bị trùng lặp');
    }

    // Kiểm tra mọi workDate đều nằm trong khoảng [startDate, endDate]
    for (const item of dto.items) {
      for (const slot of item.slots) {
        const workDate = new Date(slot.workDate);
        if (workDate < startDate || workDate > endDate) {
          throw new BadRequestException(
            `Ngày ${slot.workDate} của nhân viên ${item.userId} nằm ngoài khoảng ${dto.startDate} - ${dto.endDate}`,
          );
        }
      }
    }

    // Kiểm tra nhân viên hợp lệ (tồn tại, đang hoạt động, role PART_TIME)
    const validUsers = await this.availabilitiesRepository.findValidPartTimeUserIds(uniqueUserIds);
    if (validUsers.length !== uniqueUserIds.length) {
      throw new NotFoundException('Có nhân viên không tồn tại, đã nghỉ việc hoặc không phải Part-time');
    }

    // Flatten thành danh sách record để ghi DB
    const records = dto.items.flatMap((item) =>
      item.slots.map((slot) => ({
        userId: item.userId,
        workDate: new Date(slot.workDate),
        period: slot.period,
      })),
    );

    const syncedUsers = await this.availabilitiesRepository.syncForUsers({
      userIds: uniqueUserIds,
      startDate,
      endDate,
      records,
    });

    return this.toUserAvailabilityResponses(syncedUsers);
  }

  async findAll(
    query: QueryAvailabilitiesDto,
  ): Promise<PaginatedResult<UserAvailabilityResponseDto>> {
    const { startDate, endDate } = this.parseDateRange(query.startDate, query.endDate);

    const { items, total } = await this.availabilitiesRepository.findUsersWithAvailabilitiesPaginated({
      startDate,
      endDate,
      storeId: query.storeId,
      search: query.search,
      limit: query.limit,
      offset: query.offset,
    });

    return {
      items: this.toUserAvailabilityResponses(items),
      meta: {
        total,
        limit: query.limit,
        offset: query.offset,
      },
    };
  }

  async exportTemplate(query: AvailabilitiesFilterDto): Promise<{
    buffer: Buffer;
    filename: string;
  }> {
    const { startDate, endDate } = this.parseDateRange(query.startDate, query.endDate, 31);

    const users = await this.availabilitiesRepository.findUsersWithAvailabilities({
      startDate,
      endDate,
      storeId: query.storeId,
      search: query.search,
    });

    const buffer = await this.availabilitiesExcelService.buildTemplateBuffer({
      users,
      startDate,
      endDate,
    });

    return {
      buffer,
      filename: `lich-ranh-mau-${query.startDate}_${query.endDate}.xlsx`,
    };
  }

  async importPreview(
    file: { originalname: string; mimetype: string; buffer: Buffer } | undefined,
    dto: ImportAvailabilitiesDto,
  ): Promise<ImportAvailabilitiesPreviewResponseDto> {
    if (!file) {
      throw new BadRequestException('Vui lòng đính kèm file Excel (.xlsx)');
    }

    const isExcel =
      file.originalname.toLowerCase().endsWith('.xlsx') ||
      file.mimetype ===
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (!isExcel) {
      throw new BadRequestException('Chỉ hỗ trợ định dạng file .xlsx');
    }

    const { startDate, endDate } = this.parseDateRange(dto.startDate, dto.endDate, 31);
    const activeUsers = await this.availabilitiesRepository.findAllActivePartTimeUsers();

    return this.availabilitiesExcelService.parseAndValidateImport({
      buffer: file.buffer,
      startDate,
      endDate,
      activeUsers,
    });
  }

  private parseDateRange(
    start: string,
    end: string,
    maxDays?: number,
  ): { startDate: Date; endDate: Date } {
    const startDate = new Date(start);
    const endDate = new Date(end);

    if (startDate > endDate) {
      throw new BadRequestException('startDate phải nhỏ hơn hoặc bằng endDate');
    }

    if (maxDays !== undefined) {
      const diffDays =
        Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      if (diffDays > maxDays) {
        throw new BadRequestException(`Khoảng ngày không được vượt quá ${maxDays} ngày`);
      }
    }

    return { startDate, endDate };
  }

  private toUserAvailabilityResponses(
    users: UserWithAvailabilities[],
  ): UserAvailabilityResponseDto[] {
    return users.map((u) => ({
      user: {
        id: u.id,
        fullName: u.fullName,
        phone: u.phone,
        role: u.role,
        maxHoursPerWeek: u.maxHoursPerWeek,
        isActive: u.isActive,
        stores: u.userStores.map((us) => ({
          id: us.store.id,
          name: us.store.name,
          isPrimary: us.isPrimary,
        })),
      },
      slots: u.availabilities.map((slot) => ({
        workDate: slot.workDate.toISOString().slice(0, 10),
        period: slot.period,
      })),
    }));
  }

  findOne(id: number) {
    return `This action returns a #${id} availability`;
  }

  update(id: number, updateAvailabilityDto: UpdateAvailabilityDto) {
    return `This action updates a #${id} availability`;
  }

  remove(id: number) {
    return `This action removes a #${id} availability`;
  }
}
