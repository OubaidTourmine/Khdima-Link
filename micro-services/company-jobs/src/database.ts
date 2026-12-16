import { PrismaClient } from './generated/prisma/client.js';

export function createDatabase(connectionString: string) {
  return new PrismaClient({ datasourceUrl: connectionString });
}
