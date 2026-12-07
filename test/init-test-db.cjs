const { mongo: { MongoClient } } = require('mongoose');
const client = new MongoClient('mongodb://127.0.0.1:27037/admin?directConnection=true', { serverSelectionTimeoutMS: 5000 });
(async () => {
  try {
    await client.connect();
    try { await client.db('admin').command({ replSetInitiate: { _id: 'promptDriveTests', members: [{ _id: 0, host: '127.0.0.1:27037' }] } }); }
    catch (error) { if (error.codeName !== 'AlreadyInitialized') throw error; }
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if ((await client.db('admin').command({ hello: 1 })).isWritablePrimary) { console.log('Disposable local replica set ready.'); return; }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error('Local replica set did not elect a primary.');
  } finally { await client.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
