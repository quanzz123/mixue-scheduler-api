import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import {
  ApiPaginatedResponse,
  ApiSuccessResponse,
  CurrentUser,
  type RequestUser,
  Roles,
} from '../../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../../common/guards';
import {
  CreateUserDto,
  QueryAllUsersDto,
  QueryUserDto,
  ResetPasswordDto,
  UpdateUserDto,
  UserResponseDto,
} from './dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) { }

  @Post()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Tạo nhân viên mới (ADMIN)' })
  @ApiSuccessResponse(UserResponseDto, { status: 201 })
  @ApiResponse({ status: 409, description: 'Số điện thoại đã được sử dụng' })
  create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  @Get()
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Lấy danh sách nhân viên (ADMIN, SHIFT_LEADER, PART_TIME)' })
  @ApiPaginatedResponse(UserResponseDto)
  findAll(@Query() query: QueryUserDto) {
    return this.usersService.findAll(query);
  }

  @Get('all')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER)
  @ApiOperation({ summary: 'Lấy toàn bộ danh sách nhân viên không phân trang (ADMIN, SHIFT_LEADER)' })
  @ApiSuccessResponse(UserResponseDto, { isArray: true })
  findAllWithoutPagination(@Query() query: QueryAllUsersDto) {
    return this.usersService.findAllWithoutPagination(query);
  }

  @Get(':id')
  @Roles(Role.ADMIN, Role.SHIFT_LEADER, Role.PART_TIME)
  @ApiOperation({ summary: 'Xem chi tiết nhân viên (ADMIN, SHIFT_LEADER, PART_TIME)' })
  @ApiSuccessResponse(UserResponseDto)
  @ApiResponse({ status: 404, description: 'Nhân viên không tồn tại' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findOne(id);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Cập nhật thông tin nhân viên (ADMIN)' })
  @ApiSuccessResponse(UserResponseDto)
  @ApiResponse({ status: 404, description: 'Nhân viên không tồn tại' })
  @ApiResponse({ status: 409, description: 'Số điện thoại đã được sử dụng' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.update(id, dto);
  }

  @Patch(':id/reset-password')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Đặt lại mật khẩu cho nhân viên, chỉ quản trị viên mới có quyền' })
  @ApiSuccessResponse(UserResponseDto)
  @ApiResponse({ status: 403, description: 'Chỉ ADMIN mới có quyền thực hiện' })
  @ApiResponse({ status: 404, description: 'Nhân viên không tồn tại' })
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetPasswordDto,
  ) {
    return this.usersService.resetPassword(id, dto);
  }

  @Patch(':id/activate')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Kích hoạt tài khoản nhân viên (ADMIN)' })
  @ApiSuccessResponse(UserResponseDto)
  @ApiResponse({ status: 403, description: 'Chỉ ADMIN mới có quyền thực hiện' })
  @ApiResponse({ status: 404, description: 'Nhân viên không tồn tại' })
  activate(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.activate(id);
  }

  @Patch(':id/deactivate')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Khóa tài khoản nhân viên (ADMIN)' })
  @ApiSuccessResponse(UserResponseDto)
  @ApiResponse({ status: 400, description: 'Không thể tự khóa chính mình' })
  @ApiResponse({ status: 403, description: 'Chỉ ADMIN mới có quyền thực hiện' })
  @ApiResponse({ status: 404, description: 'Nhân viên không tồn tại' })
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: RequestUser,
  ) {
    return this.usersService.deactivate(id, currentUser.id);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Xóa nhân viên (ADMIN)' })
  @ApiSuccessResponse(UserResponseDto)
  @ApiResponse({ status: 404, description: 'Nhân viên không tồn tại' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.remove(id);
  }
}
