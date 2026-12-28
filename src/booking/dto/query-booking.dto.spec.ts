import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { QueryBookingDto } from './qurey-booking.dto';

describe('Booking search query', () => {
  it.each(['Toyota Corolla', 'a'.repeat(100), '', undefined])('accepts an optional bounded search string', async (search) => {
    expect(await validate(plainToInstance(QueryBookingDto, { search }))).toHaveLength(0);
  });

  it.each([['nested'], { $ne: '' }, 123, 'a'.repeat(101)])('rejects invalid search values', async (search) => {
    expect(await validate(plainToInstance(QueryBookingDto, { search }))).not.toHaveLength(0);
  });
});
