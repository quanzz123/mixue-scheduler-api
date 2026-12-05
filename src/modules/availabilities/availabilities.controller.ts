import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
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
import { ApiSuccessResponse, Roles } from '../../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../../common/guards';
import { AvailabilitiesService } from './services';
import {
  ImportAvailabilitiesDto,
  ImportAvailabilitiesPreviewResponseDto,
  QueryAvailabilitiesDto,
  SyncAvailabilitiesDto,
  UserAvailabilityResponseDto,
} from './dto';
import { CreateAvailabilityDto } from './dto/create-availability.dto';
import { UpdateAvailabilityDto } from './dto/update-availability.dto';

@ApiTags('Availabilities')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('availabilities')
export class AvailabilitiesController {
  constructor(private readonly availabilitiesService: AvailabilitiesService) { }

  @Post()
  create(@Body() createAvailabilityDto: CreateAvailabilityDto) {
    return this.availabilitiesService.create(createAvailabilityDto);
  }

  @Get()
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Lấy danh sách lịch rảnh theo tuần (ADMIN, SHIFT_LEADER)' })
  @ApiSuccessResponse(UserAvailabilityResponseDto, {
    isArray: true,
    description: 'Danh sách lịch rảnh gom nhóm theo từng nhân viên',
  })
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
    @Query() query: QueryAvailabilitiesDto,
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

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.availabilitiesService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateAvailabilityDto: UpdateAvailabilityDto) {
    return this.availabilitiesService.update(+id, updateAvailabilityDto);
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

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.availabilitiesService.remove(+id);
  }
}
