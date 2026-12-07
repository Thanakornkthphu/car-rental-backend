const { mongoUri } = require('./seed-flow-db.cjs');
process.env.MONGO_URI = mongoUri;
process.env.JWT_SECRET = 'local-flow-checks-only';
process.env.NODE_ENV = 'test';
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe } = require('@nestjs/common');
const { DocumentBuilder, SwaggerModule } = require('@nestjs/swagger');
const { AppModule } = require('../dist/app.module');
(async () => {
  const app = await NestFactory.create(AppModule);
  app.enableCors();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  const config = new DocumentBuilder().setTitle('Car Rental API').setVersion('1.0').addBearerAuth().build();
  SwaggerModule.setup('api', app, SwaggerModule.createDocument(app, config));
  app.enableShutdownHooks();
  await app.listen(4321, '127.0.0.1');
  console.log('Disposable test API: http://127.0.0.1:4321');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
