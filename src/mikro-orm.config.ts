import { defineConfig } from '@mikro-orm/postgresql';
import { Migrator } from '@mikro-orm/migrations';

export default defineConfig({
  host: process.env.DATABASE_HOST || 'localhost',
  port: parseInt(process.env.DATABASE_PORT || '5433'),
  user: process.env.DATABASE_USER || 'wagering_user',
  password: process.env.DATABASE_PASSWORD || 'wagering_pass',
  dbName: process.env.DATABASE_NAME || 'wagering',
  entities: ['./dist/**/*.entity.js'],
  entitiesTs: ['./src/**/*.entity.ts'],
  migrations: {
    path: './migrations',
    pathTs: './migrations',
  },
  extensions: [Migrator],
  discovery: {
    inferDefaultValues: false,
  },
  debug: false,
});
