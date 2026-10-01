import { runMigrations } from '../src/db/migrate.js';

export default async function setup(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'API tests run against a real PostgreSQL. Set DATABASE_URL to an empty database, e.g.\n' +
        '  DATABASE_URL=postgres://bidstream:bidstream@localhost:5432/bidstream_test npm test',
    );
  }
  await runMigrations(url);
}
