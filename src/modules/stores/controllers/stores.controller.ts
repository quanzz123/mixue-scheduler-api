import { Controller, Get, Post, Body, Patch, Param, Delete, UseGuards, Query, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ApiPaginatedResponse, ApiSuccessResponse, Roles } from '../../../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../../../common/guards';
import { StoresService } from '../services';
import { AssignStaffBulkDto, AssignStaffDto, CreateStoreDto, QueryStoreDto, QueryStoreStaffDto, StoreResponseDto, StoreStaffResponseDto, SyncStoreStaffDto, UpdateStoreDto } from '../dto';

@ApiTags('Stores')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('stores')
export class StoresController {
  constructor(private readonly storesService: StoresService) { }

  @Post()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Tạo cửa hàng mới (ADMIN)' })
  @ApiSuccessResponse(StoreResponseDto, { status: 201 })
  @ApiResponse({ status: 403, description: 'Chỉ ADMIN mới có quyền thực hiện' })
  @ApiResponse({ status: 409, description: 'Tên cửa hàng đã tồn tại' })
  create(@Body() createStoreDto: CreateStoreDto) {
    return this.storesService.create(createStoreDto);
  }

  @Get()
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Danh sách của hàng có phân trang' })
  @ApiPaginatedResponse(StoreResponseDto, 'Danh sách cửa hàng')
  findAll(@Query() query: QueryStoreDto) {
    return this.storesService.findAll(query);
  }

  @Get(':id')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Xem chi tiết xem chi tiết của hàng' })
  @ApiSuccessResponse(StoreResponseDto)
  @ApiResponse({ status: 404, description: 'Của hàng không tồn tại' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.storesService.findOne(id);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Cập nhật thông tin của hàng(ADMIN)' })
  @ApiSuccessResponse(StoreResponseDto)
  @ApiResponse({ status: 404, description: 'Của hàng không tồn tại' })
  @ApiResponse({ status: 409, description: 'Tên của hàng đã được sử dụng' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStoreDto,
  ) {
    return this.storesService.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Xóa cửa hàng (ADMIN)' })
  @ApiSuccessResponse(StoreResponseDto)
  @ApiResponse({ status: 403, description: 'Chỉ ADMIN mới có quyền thực hiện' })
  @ApiResponse({ status: 404, description: 'Cửa hàng không tồn tại' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.storesService.remove(id);
  }

  //==========================UserStore==================================================
  @Get(':storeId/staff')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Danh sách nhân viên của cửa hàng (phân trang, lọc)' })
  @ApiPaginatedResponse(StoreStaffResponseDto, 'Danh sách nhân viên của cửa hàng')
  @ApiResponse({ status: 404, description: 'Cửa hàng không tồn tại' })
  getStaff(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() query: QueryStoreStaffDto,
  ) {
    return this.storesService.getStaff(storeId, query);
  }

  @Post(':storeId/staff')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Gán nhiều nhân viên vào cửa hàng (ADMIN)' })
  @ApiSuccessResponse(StoreStaffResponseDto, { status: 201, isArray: true })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ hoặc có nhân viên ngừng hoạt động' })
  @ApiResponse({ status: 403, description: 'Chỉ ADMIN mới có quyền thực hiện' })
  @ApiResponse({ status: 404, description: 'Cửa hàng hoặc nhân viên không tồn tại' })
  @ApiResponse({ status: 409, description: 'Có nhân viên đã được phân công vào cửa hàng này' })
  assignStaff(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() dto: AssignStaffBulkDto,
  ) {
    return this.storesService.assignStaff(storeId, dto);
  }

  @Put(':storeId/staff')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Đồng bộ toàn bộ danh sách nhân viên của cửa hàng (ADMIN)' })
  @ApiSuccessResponse(StoreStaffResponseDto, { isArray: true })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ hoặc có nhân viên ngừng hoạt động' })
  @ApiResponse({ status: 403, description: 'Chỉ ADMIN mới có quyền thực hiện' })
  @ApiResponse({ status: 404, description: 'Cửa hàng hoặc nhân viên không tồn tại' })
  syncStaff(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() dto: SyncStoreStaffDto,
  ) {
    return this.storesService.syncStaff(storeId, dto);
  }
}
