import {
  encryptCredential,
  decryptCredential,
} from '../utils/credential-encryption.js';

export async function rotateCredentials(client, nextKey, apply = false) {
  if (
    !/^[0-9a-f]{64}$/i.test(nextKey ?? '') ||
    nextKey.toLowerCase() === process.env.DB_ENCRYPTION_KEY.toLowerCase()
  ) {
    throw new Error(
      'Provide a distinct 32-byte key as NEXT_DB_ENCRYPTION_KEY.'
    );
  }
  const key = Buffer.from(nextKey, 'hex');
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query(
      'LOCK TABLE database_connections IN SHARE ROW EXCLUSIVE MODE'
    );
    const { rows } = await client.query(
      "SELECT id,password_encrypted FROM database_connections WHERE password_encrypted <> ''"
    );
    for (const row of rows) {
      const password = decryptCredential(row.password_encrypted);
      const encrypted = encryptCredential(password, key);
      if (decryptCredential(encrypted, key) !== password)
        throw new Error('Rotation check failed.');
      if (apply)
        await client.query(
          'UPDATE database_connections SET password_encrypted=$1,updated_at=NOW() WHERE id=$2',
          [encrypted, row.id]
        );
    }
    await client.query(apply ? 'COMMIT' : 'ROLLBACK');
    return rows.length;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    key.fill(0);
  }
}
