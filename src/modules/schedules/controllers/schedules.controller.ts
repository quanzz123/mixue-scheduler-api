import { Body, Controller, Get, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import {
  ApiSuccessResponse,
  CurrentUser,
  type RequestUser,
  Roles,
} from '../../../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';
import {
  AutoGenerateBulkSchedulesDto,
  AutoGenerateSchedulesDto,
  AutoGenerateSchedulesResponseDto,
  PublishSchedulesDto,
  PublishSchedulesResponseDto,
  QueryMySchedulesDto,
  QuerySchedulesDto,
  SyncSchedulesDto,
  WeeklySchedulesResponseDto,
} from '../dto';
import { SchedulesService } from '../services';

@ApiTags('Schedules')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('schedules')
export class SchedulesController {
  constructor(private readonly schedulesService: SchedulesService) {}

  @Get()
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Lấy lịch làm việc theo tuần và tổng giờ nhân viên (ADMIN, SHIFT_LEADER)' })
  @ApiSuccessResponse(WeeklySchedulesResponseDto, {
    description: 'Danh sách ca làm việc và thống kê giờ làm trong tuần',
  })
  @ApiResponse({ status: 400, description: 'Khoảng ngày không hợp lệ' })
  findAll(@Query() query: QuerySchedulesDto) {
    return this.schedulesService.findAll(query);
  }

  @Get('me')
  @Roles(Role.SHIFT_LEADER, Role.PART_TIME)
  @ApiOperation({ summary: 'Nhân viên xem lịch làm việc chính thức (PUBLISHED) của bản thân' })
  @ApiSuccessResponse(WeeklySchedulesResponseDto, {
    description: 'Lịch làm việc đã công bố của nhân viên',
  })
  @ApiResponse({ status: 400, description: 'Khoảng ngày không hợp lệ' })
  findMine(
    @CurrentUser() user: RequestUser,
    @Query() query: QueryMySchedulesDto,
  ) {
    return this.schedulesService.findMine(user.id, query);
  }

  @Put('bulk-sync')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Xếp / đồng bộ lịch nháp (DRAFT) theo tuần cho nhiều cửa hàng (ADMIN, SHIFT_LEADER)' })
  @ApiSuccessResponse(WeeklySchedulesResponseDto, {
    description: 'Đồng bộ lịch nháp thành công',
  })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ hoặc nhân viên chưa đăng ký rảnh' })
  @ApiResponse({ status: 404, description: 'Cửa hàng không tồn tại' })
  @ApiResponse({ status: 409, description: 'Nhân viên bị trùng ca ở cửa hàng khác' })
  syncBulk(@Body() dto: SyncSchedulesDto) {
    return this.schedulesService.syncBulk(dto);
  }

  @Post('publish')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Chốt và công bố lịch (DRAFT -> PUBLISHED) (ADMIN, SHIFT_LEADER)' })
  @ApiSuccessResponse(PublishSchedulesResponseDto, {
    status: 201,
    description: 'Công bố lịch thành công',
  })
  @ApiResponse({ status: 400, description: 'Khoảng ngày không hợp lệ' })
  publish(@Body() dto: PublishSchedulesDto) {
    return this.schedulesService.publish(dto);
  }

  @Post('auto-generate')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({
    summary: 'Gợi ý xếp lịch tự động cho 1 cửa hàng (chỉ trả về preview, chưa lưu DB)',
  })
  @ApiSuccessResponse(AutoGenerateSchedulesResponseDto, {
    status: 201,
    description: 'Danh sách gợi ý xếp lịch và các ca thiếu người (nếu có)',
  })
  @ApiResponse({ status: 400, description: 'Khoảng ngày không hợp lệ' })
  @ApiResponse({ status: 404, description: 'Cửa hàng không tồn tại' })
  autoGenerate(@Body() dto: AutoGenerateSchedulesDto) {
    return this.schedulesService.autoGenerate(dto);
  }

  @Post('auto-generate-bulk')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({
    summary: 'Gợi ý xếp lịch tự động cho nhiều cửa hàng cùng lúc (chỉ trả về preview, chưa lưu DB)',
  })
  @ApiSuccessResponse(AutoGenerateSchedulesResponseDto, {
    status: 201,
    description: 'Danh sách gợi ý xếp lịch cho các cửa hàng đã chọn và các ca thiếu người (nếu có)',
  })
  @ApiResponse({ status: 400, description: 'Khoảng ngày hoặc danh sách storeIds không hợp lệ' })
  @ApiResponse({ status: 404, description: 'Có cửa hàng không tồn tại' })
  autoGenerateBulk(@Body() dto: AutoGenerateBulkSchedulesDto) {
    return this.schedulesService.autoGenerateBulk(dto);
  }
}
