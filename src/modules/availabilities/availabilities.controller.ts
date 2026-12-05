import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import {
  ApiPaginatedResponse,
  ApiSuccessResponse,
  CurrentUser,
  type RequestUser,
  Roles,
} from '../../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../../common/guards';
import { AvailabilitiesService } from './services';
import {
  AvailabilitiesFilterDto,
  ImportAvailabilitiesDto,
  ImportAvailabilitiesPreviewResponseDto,
  QueryAvailabilitiesDto,
  QueryUserAvailabilityDto,
  SyncAvailabilitiesDto,
  UserAvailabilityResponseDto,
} from './dto';
import { CreateAvailabilityDto } from './dto/create-availability.dto';

@ApiTags('Availabilities')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('availabilities')
export class AvailabilitiesController {
  constructor(private readonly availabilitiesService: AvailabilitiesService) { }

  @Post()
  @Roles(Role.PART_TIME)
  @ApiOperation({ summary: 'Nhân viên Part-time tự đăng ký / cập nhật lịch rảnh theo tuần' })
  @ApiSuccessResponse(UserAvailabilityResponseDto, {
    status: 201,
    description: 'Đăng ký lịch rảnh thành công',
  })
  @ApiResponse({ status: 400, description: 'Khoảng ngày hoặc slot không hợp lệ' })
  create(
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateAvailabilityDto,
  ) {
    return this.availabilitiesService.create(user.id, dto);
  }

  @Get()
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Lấy danh sách lịch rảnh theo tuần có phân trang (ADMIN, SHIFT_LEADER)' })
  @ApiPaginatedResponse(
    UserAvailabilityResponseDto,
    'Danh sách lịch rảnh theo tuần có phân trang',
  )
  @ApiResponse({ status: 400, description: 'Khoảng ngày không hợp lệ' })
  findAll(@Query() query: QueryAvailabilitiesDto) {
    return this.availabilitiesService.findAll(query);
  }

  @Get('export-template')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Xuất file Excel mẫu có sẵn danh sách nhân viên (ADMIN, SHIFT_LEADER)' })
  @ApiProduces('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  @ApiResponse({ status: 200, description: 'File Excel mẫu (.xlsx)' })
  @ApiResponse({ status: 400, description: 'Khoảng ngày không hợp lệ' })
  async exportTemplate(
    @Query() query: AvailabilitiesFilterDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { buffer, filename } = await this.availabilitiesService.exportTemplate(query);
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
    return new StreamableFile(buffer);
  }

  @Post('import-preview')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 2 * 1024 * 1024 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Đọc & kiểm tra file Excel lịch rảnh trước khi lưu (ADMIN, SHIFT_LEADER)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'startDate', 'endDate'],
      properties: {
        file: { type: 'string', format: 'binary', description: 'File Excel (.xlsx)' },
        startDate: { type: 'string', example: '2026-12-07' },
        endDate: { type: 'string', example: '2026-12-13' },
      },
    },
  })
  @ApiSuccessResponse(ImportAvailabilitiesPreviewResponseDto, {
    status: 201,
    description: 'Kết quả đọc file Excel và danh sách lỗi (nếu có)',
  })
  @ApiResponse({ status: 400, description: 'File không hợp lệ hoặc sai khoảng ngày' })
  importPreview(
    @UploadedFile()
    file: { originalname: string; mimetype: string; buffer: Buffer } | undefined,
    @Body() dto: ImportAvailabilitiesDto,
  ) {
    return this.availabilitiesService.importPreview(file, dto);
  }

  @Get('me')
  @Roles(Role.PART_TIME)
  @ApiOperation({ summary: 'Nhân viên xem lịch rảnh đã đăng ký của bản thân' })
  @ApiSuccessResponse(UserAvailabilityResponseDto, {
    description: 'Thông tin nhân viên và toàn bộ lịch rảnh đã đăng ký',
  })
  findMine(
    @CurrentUser() user: RequestUser,
    @Query() query: QueryUserAvailabilityDto,
  ) {
    return this.availabilitiesService.findByUser(user.id, query);
  }

  @Put('me')
  @Roles(Role.PART_TIME)
  @ApiOperation({ summary: 'Nhân viên tự cập nhật lại lịch rảnh theo tuần' })
  @ApiSuccessResponse(UserAvailabilityResponseDto, {
    description: 'Cập nhật lịch rảnh thành công',
  })
  @ApiResponse({ status: 400, description: 'Khoảng ngày hoặc slot không hợp lệ' })
  updateMine(
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateAvailabilityDto,
  ) {
    return this.availabilitiesService.create(user.id, dto);
  }

  @Get('user/:userId')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Xem toàn bộ lịch rảnh của 1 nhân viên (ADMIN, SHIFT_LEADER)' })
  @ApiSuccessResponse(UserAvailabilityResponseDto)
  @ApiResponse({ status: 404, description: 'Nhân viên không tồn tại' })
  findByUser(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Query() query: QueryUserAvailabilityDto,
  ) {
    return this.availabilitiesService.findByUser(userId, query);
  }

  @Put('user/:userId')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Sửa lịch rảnh theo tuần cho 1 nhân viên (ADMIN, SHIFT_LEADER)' })
  @ApiSuccessResponse(UserAvailabilityResponseDto)
  @ApiResponse({ status: 400, description: 'Khoảng ngày hoặc slot không hợp lệ' })
  @ApiResponse({ status: 404, description: 'Nhân viên không tồn tại' })
  updateByUser(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: CreateAvailabilityDto,
  ) {
    return this.availabilitiesService.updateByUser(userId, dto);
  }

  @Put('bulk-sync')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Đồng bộ lịch rảnh theo tuần cho nhiều nhân viên (ADMIN, SHIFT_LEADER)' })
  @ApiSuccessResponse(UserAvailabilityResponseDto, {
    isArray: true,
    description: 'Đồng bộ lịch rảnh thành công',
  })
  @ApiResponse({ status: 400, description: 'Khoảng ngày không hợp lệ hoặc trùng userId' })
  @ApiResponse({ status: 404, description: 'Có nhân viên không hợp lệ' })
  syncBulk(@Body() dto: SyncAvailabilitiesDto) {
    return this.availabilitiesService.syncBulk(dto);
  }

  // @Get(':id')
  // findOne(@Param('id') id: string) {
  //   return this.availabilitiesService.findOne(+id);
  // }

  // @Patch(':id')
  // update(@Param('id') id: string, @Body() updateAvailabilityDto: UpdateAvailabilityDto) {
  //   return this.availabilitiesService.update(+id, updateAvailabilityDto);
  // }

  // @Delete(':id')
  // remove(@Param('id') id: string) {
  //   return this.availabilitiesService.remove(+id);
  // }
}
