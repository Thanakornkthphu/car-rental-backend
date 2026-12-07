import { Model } from 'mongoose';
import { BookingDocument } from './schemas/booking.schema';

export const PAYMENT_WINDOW_MS = 15 * 60 * 1000;

export async function expirePendingBookings(model: Model<BookingDocument>) {
  const now = new Date();
  await model.updateMany({
    status: 'pending',
    $or: [
      { expiresAt: { $lte: now } },
      { expiresAt: { $exists: false }, createdAt: { $lte: new Date(now.getTime() - PAYMENT_WINDOW_MS) } },
    ],
  }, { $set: { status: 'cancelled' } }).exec();
}
