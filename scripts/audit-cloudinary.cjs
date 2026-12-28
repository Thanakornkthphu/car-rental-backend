const { MongoClient } = require('mongoose').mongo;

const OWNED_ID = /^prompt-drive\/(avatars|cars)\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RETENTION_MS = 30 * 86400000;

function getOwnedPublicId(value, cloudName) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    const prefix = `/${cloudName}/image/upload/`;
    if (url.hostname !== 'res.cloudinary.com' || !url.pathname.startsWith(prefix)) return null;
    const path = decodeURIComponent(url.pathname.slice(prefix.length));
    const match = path.match(/(?:^|\/)(prompt-drive\/(?:avatars|cars)\/[^/]+)$/);
    const publicId = match?.[1].replace(/\.[^.]+$/, '');
    return publicId && OWNED_ID.test(publicId) ? publicId : null;
  } catch { return null; }
}

function findUnusedImages(resources, references, now = Date.now()) {
  return resources.filter(asset => {
    const created = Date.parse(asset.created_at);
    return asset.resource_type === 'image' && asset.type === 'upload' &&
      OWNED_ID.test(asset.public_id) && !references.has(asset.public_id) &&
      Number.isFinite(created) && created < now - RETENTION_MS;
  }).map(({ public_id, created_at, bytes }) => ({ public_id, created_at, bytes }));
}

async function audit() {
  const { MONGO_URI, CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret } = process.env;
  if (!MONGO_URI || !cloudName || !/^[\w-]+$/.test(cloudName) || !key || !secret) {
    throw new Error('Set MONGO_URI and the three backend CLOUDINARY variables before auditing');
  }
  const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    const references = new Set();
    for (const [collection, projection] of [['cars', { image: 1, images: 1 }], ['users', { avatarUrl: 1 }]]) {
      for await (const item of client.db().collection(collection).find({}, { projection })) {
        for (const value of [item.image, ...(Array.isArray(item.images) ? item.images : []), item.avatarUrl]) {
          const publicId = getOwnedPublicId(value, cloudName);
          if (publicId) references.add(publicId);
        }
      }
    }
    const resources = [];
    let cursor;
    const seen = new Set();
    do {
      const url = new URL(`https://api.cloudinary.com/v1_1/${cloudName}/resources/image/upload`);
      url.searchParams.set('prefix', 'prompt-drive/');
      url.searchParams.set('max_results', '500');
      if (cursor) url.searchParams.set('next_cursor', cursor);
      const response = await fetch(url, {
        headers: { Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}` },
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error(`Cloudinary audit failed (HTTP ${response.status})`);
      const body = await response.json();
      if (!Array.isArray(body.resources)) throw new Error('Cloudinary returned an invalid resource list');
      resources.push(...body.resources);
      cursor = body.next_cursor;
      if (cursor && (typeof cursor !== 'string' || seen.has(cursor))) throw new Error('Invalid Cloudinary pagination cursor');
      if (cursor) seen.add(cursor);
    } while (cursor);
    console.log(JSON.stringify({
      generatedAt: new Date().toISOString(), readOnly: true, retentionDays: 30,
      listed: resources.length, referenced: references.size,
      candidates: findUnusedImages(resources, references),
      limitation: 'Candidates require owner review for external references and a fresh database check before manual deletion. No assets were deleted.',
    }, null, 2));
  } finally { await client.close(); }
}

module.exports = { getOwnedPublicId, findUnusedImages };
if (require.main === module) audit().catch(error => {
  console.error(error.message?.startsWith('Cloudinary') || error.message?.startsWith('Set ') || error.message === 'Invalid Cloudinary pagination cursor'
    ? error.message : 'Image audit failed; check database/provider connectivity and credentials locally.');
  process.exitCode = 1;
});
