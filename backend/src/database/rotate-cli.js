import pool from './postgres.connection.js';
import { rotateCredentials } from './rotate-credentials.js';

const apply = process.argv.includes('--apply');
let client;
try {
  client = await pool.connect();
  const count = await rotateCredentials(
    client,
    process.env.NEXT_DB_ENCRYPTION_KEY,
    apply
  );
  console.log(
    apply ? 'Re-encrypted credentials' : 'Dry run verified credentials',
    count
  );
} catch {
  console.error(
    'Rotation failed. Check database connectivity, key configuration and saved credentials.'
  );
  process.exitCode = 1;
} finally {
  client?.release();
  await pool.end();
}
