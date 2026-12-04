import { Controller, Get, Post, Body, Patch, Param, Delete, UseGuards, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ApiPaginatedResponse, ApiSuccessResponse, Roles } from '../../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../../common/guards';
import { StoresService } from './stores.service';
import { CreateStoreDto, QueryStoreDto, StoreResponseDto, UpdateStoreDto } from './dto';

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
}
