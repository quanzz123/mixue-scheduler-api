import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ApiSuccessResponse, Roles } from '../../../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';
import {
  ShiftRequirementItemDto,
  ShiftRequirementResponseDto,
  SyncShiftRequirementsDto,
} from '../dto';
import { StoreShiftRequirementsService } from '../services';

@ApiTags('Stores')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('stores/:storeId/shift-requirements')
export class StoreShiftRequirementsController {
  constructor(
    private readonly storeShiftRequirementsService: StoreShiftRequirementsService,
  ) {}

  @Get()
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Lấy định mức nhân sự từng ca của cửa hàng' })
  @ApiSuccessResponse(ShiftRequirementResponseDto, { isArray: true })
  @ApiResponse({ status: 404, description: 'Cửa hàng không tồn tại' })
  findAll(@Param('storeId', ParseUUIDPipe) storeId: string) {
    return this.storeShiftRequirementsService.findAll(storeId);
  }

  @Put()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Đồng bộ định mức nhân sự các ca của cửa hàng (ADMIN)' })
  @ApiSuccessResponse(ShiftRequirementResponseDto, { isArray: true })
  @ApiResponse({ status: 400, description: 'Trùng lặp cặp dayOfWeek và period' })
  @ApiResponse({ status: 404, description: 'Cửa hàng không tồn tại' })
  sync(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() dto: SyncShiftRequirementsDto,
  ) {
    return this.storeShiftRequirementsService.sync(storeId, dto);
  }

  @Patch()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Tạo hoặc cập nhật nhanh định mức 1 ca của cửa hàng (ADMIN)' })
  @ApiSuccessResponse(ShiftRequirementResponseDto)
  @ApiResponse({ status: 404, description: 'Cửa hàng không tồn tại' })
  upsert(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() dto: ShiftRequirementItemDto,
  ) {
    return this.storeShiftRequirementsService.upsert(storeId, dto);
  }

  @Delete(':requirementId')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Xóa định mức riêng của 1 ca để quay về mặc định (ADMIN)' })
  @ApiResponse({ status: 200, description: 'Xóa thành công' })
  @ApiResponse({ status: 404, description: 'Cửa hàng hoặc cấu hình ca không tồn tại' })
  remove(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('requirementId', ParseUUIDPipe) requirementId: string,
  ) {
    return this.storeShiftRequirementsService.remove(storeId, requirementId);
  }
}
