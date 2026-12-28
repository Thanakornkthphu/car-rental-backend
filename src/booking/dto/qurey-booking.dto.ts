import { IsEnum, IsOptional, IsString, MaxLength } from "class-validator";
import { ApiPropertyOptional } from '@nestjs/swagger';


export class QueryBookingDto {
    @ApiPropertyOptional({ description: 'Case-insensitive literal search by car name or booking ID', maxLength: 100 })
    @IsOptional()
    @IsString()
    @MaxLength(100)
    search?: string;

    @IsOptional()
    @IsString()
    page?: string;

    @IsOptional()
    @IsString()
    limit?: string;

    @IsOptional()
    @IsEnum(['createdAt', 'totalPrice', 'startDate'])
    sortBy?: string;     

    @IsOptional()
    @IsEnum(['pending', 'confirmed', 'completed', 'cancelled'])
    status?: string;

    @IsOptional()
    @IsEnum(['asc', 'desc'])
    sortOrder?: string;  
}
