import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveTarget } from '../src/database/customer-mysql.js';

test('check endpoint before DNS and validate every address including mapped IPv4', async () => {
  const config = {
    CUSTOMER_DB_TARGETS: 'db:3306',
    CUSTOMER_DB_PRIVATE_IPS: '127.0.0.1',
  };
  const lookup = async () => [{ address: '127.0.0.1' }];
  assert.equal(await resolveTarget('db', 3306, config, lookup), '127.0.0.1');
  await assert.rejects(resolveTarget('db', 3307, config, lookup), {
    statusCode: 403,
  });
  for (const address of ['::ffff:10.0.0.1', '169.254.169.254', '::1']) {
    await assert.rejects(
      resolveTarget('db', 3306, config, async () => [
        ...(await lookup()),
        { address },
      ]),
      { statusCode: 403 }
    );
  }
});
