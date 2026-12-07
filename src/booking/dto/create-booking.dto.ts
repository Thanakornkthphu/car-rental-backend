import { IsISO8601, IsMongoId, IsNotEmpty, Matches } from "class-validator";

export class CreateBookingDto {
    @IsMongoId()
    @IsNotEmpty()
    car: string;

    @IsISO8601({ strict: true, strictSeparator: true })
    @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/, {
        message: 'startDate must be in ISO 8601 format (e.g. 2026-04-20T09:00:00Z)',
    })
    @IsNotEmpty()
    startDate: string;

    @IsISO8601({ strict: true, strictSeparator: true })
    @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/, {
        message: 'endDate must be in ISO 8601 format (e.g. 2026-04-20T09:00:00Z)',
    })
    @IsNotEmpty()
    endDate: string;
}
