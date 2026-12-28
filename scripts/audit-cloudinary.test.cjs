const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getOwnedPublicId, findUnusedImages } = require('./audit-cloudinary.cjs');

const ID = 'prompt-drive/avatars/12345678-1234-4234-8234-123456789abc';
const now = Date.parse('2026-12-27T00:00:00Z');
const asset = { public_id: ID, resource_type: 'image', type: 'upload', created_at: '2026-11-01T00:00:00Z', bytes: 123 };

test('references protect originals, transformed/encoded URLs and other clouds stay outside scope', () => {
  for (const path of [`v123/${ID}.png`, `c_fill,w_100/v123/${ID}.webp`, `v123/${ID.replaceAll('/', '%2F')}.jpg?x=1`]) {
    assert.equal(getOwnedPublicId(`https://res.cloudinary.com/demo/image/upload/${path}`, 'demo'), ID);
  }
  for (const value of [null, 'bad url', `https://example.com/demo/image/upload/${ID}.png`, `https://res.cloudinary.com/other/image/upload/${ID}.png`, 'https://res.cloudinary.com/demo/image/upload/legacy.png']) {
    assert.equal(getOwnedPublicId(value, 'demo'), null);
  }
  assert.deepEqual(findUnusedImages([asset], new Set([ID]), now), []);
});

test('only unreferenced owned images older than 30 days become review candidates', () => {
  assert.deepEqual(findUnusedImages([asset], new Set(), now), [{ public_id: ID, created_at: asset.created_at, bytes: 123 }]);
  const excluded = [
    { ...asset, created_at: '2026-12-26' }, { ...asset, created_at: 'invalid' },
    { ...asset, created_at: '2026-11-27T00:00:00Z' },
    { ...asset, public_id: 'other/' + ID }, { ...asset, public_id: 'prompt-drive/cars/manual-photo' },
    { ...asset, resource_type: 'video' }, { ...asset, type: 'authenticated' },
  ];
  assert.deepEqual(findUnusedImages(excluded, new Set(), now), []);
});
