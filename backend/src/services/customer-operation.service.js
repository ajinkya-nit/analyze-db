import { getProjectDatabaseConnection } from './database-connection.service.js';
import { findDatabaseConnectionCredentialsById } from '../repositories/database-connection.repository.js';
import { openCustomerDatabase } from '../database/customer-mysql.js';
import { openPostgresCustomer } from '../database/adapters/postgres-customer.adapter.js';
import { decryptCredential } from '../utils/credential-encryption.js';
import ApiError from '../utils/ApiError.js';

export async function ownedCustomer(projectId, userId, connectionId) {
  return getProjectDatabaseConnection(projectId, userId, connectionId);
}

export async function connectSavedCustomer(connection, { idleTimeoutMs } = {}) {
  const credential = await findDatabaseConnectionCredentialsById(connection.id, connection.project_id);
  if (!credential?.password_encrypted) throw new ApiError(500, 'Saved database credentials are unavailable.');
  const config = {
    host: connection.host,
    port: Number(connection.port),
    user: connection.username,
    password: decryptCredential(credential.password_encrypted),
    database: connection.database_name,
    idleTimeoutMs,
  };
  return connection.engine === 'postgresql' ? openPostgresCustomer(config) : openCustomerDatabase(config);
}
