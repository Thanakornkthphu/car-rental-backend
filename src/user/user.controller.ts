import { Body, Controller, Get, Patch, Post, UploadedFile, UseInterceptors, UseGuards, Request } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { MAX_IMAGE_BYTES, type UploadedImage } from '../images/image.service';
import { UserService } from './user.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import * as AuthTypes from 'src/auth/types/jwt-payload';

@Controller('user')
export class UserController {
    constructor(private readonly userService: UserService) {}

    @Patch('profile/me')
    @UseGuards(JwtAuthGuard)
    updateMe(@Request() req: AuthTypes.RequestWithUser, @Body() input: UpdateProfileDto) {
        return this.userService.updateProfile(req.user.userId, input);
    }

    @Post('profile/me/avatar')
    @UseGuards(JwtAuthGuard)
    @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }))
    @ApiConsumes('multipart/form-data')
    @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
    uploadAvatar(@Request() req: AuthTypes.RequestWithUser, @UploadedFile() file: UploadedImage) {
        return this.userService.updateAvatar(req.user.userId, file);
    }

    @Get('profile/me')
    @UseGuards(JwtAuthGuard)
    getMe(@Request() req: AuthTypes.RequestWithUser) {
        return this.userService.findUserById(req.user.userId);
    }

    @Get('allUsers')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles('admin')
    findAllUsers() {
        return this.userService.findAllUsers();
    }
}
