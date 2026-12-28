const assert = require('node:assert/strict');
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe } = require('@nestjs/common');
const { mongo: { MongoClient, ObjectId } } = require('mongoose');
const bcrypt = require('bcrypt');
const { mongoUri, seedLocalDatabase } = require('./seed-flow-db.cjs');
process.env.MONGO_URI = mongoUri;
process.env.JWT_SECRET = 'local-flow-checks-only';
process.env.NODE_ENV = 'test';
const { AppModule } = require('../dist/app.module');

(async () => {
  const dbClient = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 5000 });
  let app;
  let checks = 0;
  const uploaded = [];
  try {
    await dbClient.connect();
    const db = dbClient.db();
    const { password, users, cars } = await seedLocalDatabase(db);
    app = await NestFactory.create(AppModule, { logger: ['error'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    const baseUrl = await app.getUrl();
    async function request(method, path, token, data, expected) {
      const isForm = data instanceof FormData;
      const response = await fetch(baseUrl + path, {
        method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(!isForm && data ? { 'Content-Type': 'application/json' } : {}) },
        body: data ? isForm ? data : JSON.stringify(data) : undefined,
        signal: AbortSignal.timeout(30_000),
      });
      const body = await response.json();
      if (expected) assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(body)}`);
      return { status: response.status, body };
    }
    function pass(message) { checks++; console.log(`PASS ${message}`); }
    const tokens = {};
    for (const user of users) tokens[user.name] = (await request('POST', '/auth/login', null, { email: user.email, password }, 201)).body.accessToken;
    await request('GET', '/user/profile/me', null, null, 401);
    pass('real JWT login and anonymous profile rejection');
    const start = new Date(Date.now() + 30 * 86400000); start.setUTCHours(1, 0, 0, 0);
    const period = { startDate: start.toISOString(), endDate: new Date(start.getTime() + 86400000).toISOString() };
    const search = '/cars?' + new URLSearchParams(period);
    const create = (index, expected) => request('POST', '/booking', tokens.driver, { car: cars[index]._id.toString(), ...period, totalPrice: 1 }, expected);
    const pay = (id, cardNumber, expected) => request('POST', '/payment/pay', tokens.driver, { bookingId: id, cardNumber, cardHolder: 'Local Test', expiryMonth: '12', expiryYear: '2099', cvv: '123' }, expected);
    assert.equal((await request('GET', search, null, null, 200)).body.length, 3);
    const booking = (await create(0, 201)).body.booking;
    assert.equal(booking.totalPrice, 1000);
    assert.ok(new Date(booking.expiresAt) > new Date());
    await create(0, 400);
    await create(1, 400);
    pass('availability, server-calculated price, pending deadline and overlap/status rejection');
    assert.equal((await pay(booking.id, '4000000000000002', 201)).body.payment.status, 'failed');
    assert.equal((await request('GET', `/booking/${booking.id}`, tokens.driver, null, 200)).body.status, 'pending');
    assert.equal((await pay(booking.id, '4111111111111111', 201)).body.payment.status, 'success');
    assert.equal((await request('GET', `/booking/${booking.id}`, tokens.driver, null, 200)).body.status, 'confirmed');
    await pay(booking.id, '4111111111111111', 400);
    assert.equal(await db.collection('payments').countDocuments({ booking: new ObjectId(booking.id), status: 'success' }), 1);
    pass('decline, retry original booking, confirm and prevent duplicate successful payment');
    await request('GET', `/booking/${booking.id}`, tokens.other, null, 403);
    await request('DELETE', `/booking/${booking.id}`, tokens.other, null, 403);
    await request('DELETE', `/booking/${booking.id}`, tokens.driver, null, 200);
    assert.ok((await request('GET', search, null, null, 200)).body.some(car => car._id === cars[0]._id.toString()));
    pass('ownership and cancellation release');
    const competing = await Promise.all(Array.from({ length: 6 }, () => create(2)));
    assert.equal(competing.filter(result => result.status === 201).length, 1);
    assert.ok(competing.every(result => [201, 400].includes(result.status)));
    assert.equal(await db.collection('bookings').countDocuments({ car: cars[2]._id, status: 'pending' }), 1);
    pass('six concurrent overlapping requests create exactly one booking');
    const winner = competing.find(result => result.status === 201).body.booking.id;
    const payments = await Promise.all(Array.from({ length: 4 }, () => pay(winner, '4111111111111111')));
    assert.equal(payments.filter(result => result.status === 201).length, 1);
    assert.ok(payments.every(result => [201, 400].includes(result.status)));
    assert.equal(await db.collection('payments').countDocuments({ booking: new ObjectId(winner), status: 'success' }), 1);
    pass('four concurrent payment requests create one success');
    await request('PATCH', `/booking/${winner}`, tokens.admin, { status: 'completed' }, 200);
    await request('DELETE', `/booking/${winner}`, tokens.driver, null, 400);
    await request('PATCH', `/booking/${winner}`, tokens.admin, { status: 'pending' }, 400);
    pass('completed bookings cannot be cancelled or reopened');
    const expiring = (await create(3, 201)).body.booking;
    await db.collection('bookings').updateOne({ _id: new ObjectId(expiring.id) }, { $set: { expiresAt: new Date(0) } });
    assert.ok((await request('GET', search, null, null, 200)).body.some(car => car._id === cars[3]._id.toString()));
    await pay(expiring.id, '4111111111111111', 400);
    assert.equal((await request('GET', `/booking/${expiring.id}`, tokens.driver, null, 200)).body.status, 'cancelled');
    pass('expired hold releases car and cannot be paid');
    const byId = (await request('GET', '/booking?' + new URLSearchParams({ search: booking.id, page: '1', limit: '1' }), tokens.driver, null, 200)).body;
    assert.equal(byId.meta.searchApplied, true);
    assert.equal(byId.meta.total, 1);
    assert.equal(byId.data[0]._id, booking.id);
    const hidden = (await request('GET', '/booking?' + new URLSearchParams({ search: booking.id }), tokens.other, null, 200)).body;
    assert.equal(hidden.meta.total, 0);
    const byName = '/booking?' + new URLSearchParams({ search: 'tOyOtA fLoW', page: '1', limit: '1' });
    const firstMatch = (await request('GET', byName, tokens.driver, null, 200)).body;
    const secondMatch = (await request('GET', byName.replace('page=1', 'page=2'), tokens.driver, null, 200)).body;
    assert.ok(firstMatch.meta.total > 1);
    assert.equal(firstMatch.data.length, 1);
    assert.notEqual(firstMatch.data[0]._id, secondMatch.data[0]._id);
    const literal = (await request('GET', '/booking?' + new URLSearchParams({ search: '.*' }), tokens.driver, null, 200)).body;
    assert.equal(literal.meta.total, 0);
    await request('GET', '/booking?' + new URLSearchParams({ search: 'a'.repeat(101) }), tokens.driver, null, 400);
    pass('literal car-name and booking-ID search, ownership, pagination and bounded input');
    const profile = (await request('PATCH', '/user/profile/me', tokens.driver, { name: '  Updated Driver  ', email: 'updated@prompt-drive.test', role: 'admin', password: 'injection' }, 200)).body;
    assert.equal(profile.name, 'Updated Driver'); assert.equal(profile.role, 'user'); assert.equal(profile.password, undefined);
    const stored = await db.collection('users').findOne({ _id: users[0]._id });
    assert.ok(await bcrypt.compare(password, stored.password));
    await request('PATCH', '/user/profile/me', tokens.driver, { email: users[1].email }, 409);
    await request('PATCH', '/user/profile/me', tokens.driver, { name: ' ' }, 400);
    await request('PATCH', '/user/profile/me', tokens.driver, { name: null }, 400);
    await request('PATCH', '/user/profile/me', tokens.driver, { email: 'invalid' }, 400);
    pass('profile update, validation, duplicate email, password/role injection prevention');
    await request('POST', '/cars/images', tokens.driver, new FormData(), 403);
    const bad = new FormData(); bad.set('file', new Blob(['not an image'], { type: 'image/png' }), 'spoof.png');
    await request('POST', '/cars/images', tokens.admin, bad, 400);
    const tooLarge = new FormData(); tooLarge.set('file', new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'image/png' }), 'large.png');
    await request('POST', '/cars/images', tokens.admin, tooLarge, 413);
    pass('admin upload authorization, MIME spoof and oversized file rejection');
    const carUpdate = (await request('PATCH', `/cars/${cars[0]._id}`, tokens.admin, { status: 'coming_soon', image: null, images: [] }, 200)).body;
    assert.equal(carUpdate.status, 'coming_soon');
    assert.ok(!(await request('GET', search, null, null, 200)).body.some(car => car._id === cars[0]._id.toString()));
    pass('admin status and gallery persistence affect availability');
    if (process.env.RUN_CLOUDINARY_CHECK === '1') {
      const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9XsAAAAASUVORK5CYII=', 'base64');
      function form() { const value = new FormData(); value.set('file', new Blob([image], { type: 'image/png' }), 'test.png'); return value; }
      const result = (await request('POST', '/cars/images', tokens.admin, form(), 201)).body;
      uploaded.push(result.url);
      assert.ok(result.url.startsWith('https://res.cloudinary.com/'));
      const avatar = (await request('POST', '/user/profile/me/avatar', tokens.driver, form(), 201)).body;
      uploaded.push(avatar.avatarUrl);
      assert.ok(avatar.avatarUrl.startsWith('https://res.cloudinary.com/'));
      pass('real signed Cloudinary car and avatar uploads');
    } else console.log('SKIP real Cloudinary upload (set RUN_CLOUDINARY_CHECK=1 with backend credentials)');
    console.log(`Completed ${checks} flow checks against real local Nest/MongoDB.`);
  } finally {
    if (app) await app.close();
    await dbClient.close();
    for (const url of uploaded) {
      const match = new URL(url).pathname.match(/\/image\/upload\/v\d+\/(prompt-drive\/(?:cars|avatars)\/[\w-]+)\.[a-z]+$/);
      if (!match) continue;
      const { createHash } = require('node:crypto');
      const timestamp = String(Math.floor(Date.now() / 1000));
      const publicId = match[1];
      const signature = createHash('sha1').update(`public_id=${publicId}&timestamp=${timestamp}${process.env.CLOUDINARY_API_SECRET}`).digest('hex');
      const body = new URLSearchParams({ public_id: publicId, timestamp, signature, api_key: process.env.CLOUDINARY_API_KEY });
      const response = await fetch(`https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/destroy`, { method: 'POST', body, signal: AbortSignal.timeout(20000) });
      const result = await response.json();
      assert.equal(result.result, 'ok', 'Remove only the image just created by this flow check');
    }
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
