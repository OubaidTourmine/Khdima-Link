import 'dotenv/config';
import { createDatabase } from '../src/database.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Set DATABASE_URL in the service .env before running db:check.');
  process.exitCode = 1;
} else {
  const database = createDatabase(url);
  try {
    await database.$queryRaw`SELECT 1`;
    console.log('PostgreSQL connection succeeded. No tables or migrations were created.');
  } catch {
    console.error('Database check failed. Check DATABASE_URL and that PostgreSQL is running.');
    process.exitCode = 1;
  } finally {
    await database.$disconnect();
  }
}
