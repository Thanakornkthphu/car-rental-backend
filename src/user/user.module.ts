import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from './schemas/user.schema';
import { UserController } from './user.controller';
import { UserService } from './user.service';
import { ImageModule } from '../images/image.module';

@Module({
	imports: [
		ImageModule,
		MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
	],
	exports: [UserService],
	controllers: [UserController],
	providers: [UserService],
})
export class UserModule {}
