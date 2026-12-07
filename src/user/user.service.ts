import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from '@nestjs/common';
import { User, UserDocument } from './schemas/user.schema';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { isDuplicateKeyError } from 'src/Utils/Utils';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ImageService, UploadedImage } from '../images/image.service';

@Injectable()
export class UserService {
	constructor(
		@InjectModel(User.name) private readonly userModel: Model<UserDocument>,
		private readonly imageService: ImageService,
	) {}

	async createUser(user: Partial<User>): Promise<UserDocument> {
		try {
			return await this.userModel.create(user);
		} catch (error) {
			if (isDuplicateKeyError(error)) {
				const field = Object.keys(error.keyPattern)[0];
				throw new ConflictException(`${field} already exists`);
			}
			throw new BadRequestException('Failed to create user');
		}
	}

	async findUserByEmail(email: string): Promise<UserDocument | null> {
		return this.userModel.findOne({ email }).exec();
	}

	async findUserById(id: string) {
		const user = await this.userModel.findById(id).exec();
		if (!user) return null;
		return {
			id: user._id,
			name: user.name,
			email: user.email,
			role: user.role,
			avatarUrl: user.avatarUrl ?? null,
			createdAt: user.createdAt,
			updatedAt: user.updatedAt,
		};
	}

	async updateProfile(id: string, input: UpdateProfileDto) {
		try {
			const user = await this.userModel.findByIdAndUpdate(id, { $set: input }, { returnDocument: 'after', runValidators: true }).exec();
			if (!user) throw new NotFoundException('User not found');
			return this.findUserById(id);
		} catch (error) {
			if (isDuplicateKeyError(error)) throw new ConflictException('This email is already in use');
			throw error;
		}
	}

	async updateAvatar(id: string, file: UploadedImage) {
		const avatarUrl = await this.imageService.upload(file, 'avatars');
		const user = await this.userModel.findByIdAndUpdate(id, { $set: { avatarUrl } }).exec();
		if (!user) throw new NotFoundException('User not found');
		return this.findUserById(id);
	}

	async findAllUsers() {
		const result = await this.userModel.find().exec();
		return result.map(user => {
			return {
				id: user._id,
				name: user.name,
				email: user.email,
				role: user.role,
				createdAt: user.createdAt,
				updatedAt: user.updatedAt,
			}
		})
	}
}
