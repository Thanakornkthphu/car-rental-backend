const { mongo: { MongoClient, ObjectId } } = require('mongoose');
const bcrypt = require('bcrypt');
const mongoUri = process.env.MONGO_TEST_URI || 'mongodb://127.0.0.1:27037/prompt_drive_flow_checks';
const target = new URL(mongoUri);
if (target.hostname !== '127.0.0.1' || !/^\/prompt_drive_flow_[a-z_]+$/.test(target.pathname)) {
  throw new Error('Use a disposable local prompt_drive_flow_ database only.');
}

async function seedLocalDatabase(db) {
  const password = 'FlowCheck123!';
  const hash = await bcrypt.hash(password, 4);
  for (const collection of ['users', 'cars', 'bookings', 'payments']) await db.collection(collection).deleteMany({});
  const users = ['driver', 'other', 'admin'].map((name, index) => ({
    _id: new ObjectId(`20261206000000000000010${index}`), name, email: `${name}@prompt-drive.test`, password: hash,
    role: name === 'admin' ? 'admin' : 'user', createdAt: new Date(), updatedAt: new Date(),
  }));
  const cars = Array.from({ length: 4 }, (_, index) => ({
    _id: new ObjectId(`20261206000000000000020${index}`), brand: 'Toyota', model: `Flow test ${index}`,
    year: 2027, licensePlate: `TEST-${index}`, pricePerDay: 1000, color: 'white', seats: 5,
    transmission: 'auto', fuelType: 'petrol', image: '', images: [],
    status: index === 1 ? 'coming_soon' : 'available', createdAt: new Date(), updatedAt: new Date(),
  }));
  await db.collection('users').insertMany(users);
  await db.collection('cars').insertMany(cars);
  return { users, cars, password };
}
module.exports = { mongoUri, seedLocalDatabase };
if (require.main === module) {
  const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 5000 });
  (async () => {
    try { await client.connect(); await seedLocalDatabase(client.db()); console.log('Seeded disposable local flow fixtures.'); }
    finally { await client.close(); }
  })().catch(error => { console.error(error.message); process.exitCode = 1; });
}
