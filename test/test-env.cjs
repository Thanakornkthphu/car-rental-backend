const { mongoUri } = require('./seed-flow-db.cjs');
process.env.MONGO_URI = mongoUri;
process.env.JWT_SECRET = 'local-flow-checks-only';
process.env.NODE_ENV = 'test';
