import { optimizationReport } from '../services/optimization.service.js';
import {
  recentSchemaSnapshots,
  findSchemaMetadataByConnectionId,
} from '../repositories/schema-metadata.repository.js';
import { Router } from 'express';
import { getProjectDatabaseConnection } from '../services/database-connection.service.js';
import { findDatabaseConnectionCredentialsById } from '../repositories/database-connection.repository.js';
import { decryptCredential } from '../utils/credential-encryption.js';
import { openCustomerDatabase } from '../database/customer-mysql.js';
import { readWorkload } from '../database/adapters/mysql-workload.adapter.js';
import {
  recentSamples,
  saveSample,
} from '../repositories/workload.repository.js';
import { buildWorkload } from '../services/workload.service.js';
import ApiError from '../utils/ApiError.js';

const router = Router({ mergeParams: true });

router.use(async (req, res, next) => {
  const { projectId, connectionId } = req.params;
  res.locals.customer = await getProjectDatabaseConnection(
    projectId,
    req.user.id,
    connectionId
  );
  next();
});

router.post('/workload/collect', async (req, res) => {
  const { projectId, connectionId } = req.params;
  const customer = res.locals.customer;
  if (customer.engine !== 'mysql')
    throw new ApiError(400, 'Collection requires MySQL.');
  const credential = await findDatabaseConnectionCredentialsById(
    connectionId,
    projectId
  );
  if (!credential?.password_encrypted)
    throw new ApiError(500, 'Saved credentials unavailable.');
  const data = await saveSample(connectionId, async () => {
    let db;
    try {
      db = await openCustomerDatabase({
        host: customer.host,
        port: Number(customer.port),
        user: customer.username,
        password: decryptCredential(credential.password_encrypted),
        database: customer.database_name,
      });
      return await readWorkload(db, customer.database_name);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        502,
        'Check customer database access and MySQL Performance Schema permissions.'
      );
    } finally {
      db?.destroy();
    }
  });
  res.status(201).json({ success: true, data });
});

router.get('/workload', async (req, res) => {
  const { limit = '10', fingerprint } = req.query;
  if (
    typeof limit !== 'string' ||
    !/^(?:[2-9]|[1-9][0-9]|100)$/.test(limit) ||
    (fingerprint !== undefined &&
      (typeof fingerprint !== 'string' || !/^[a-f0-9]{64}$/i.test(fingerprint)))
  ) {
    throw new ApiError(
      400,
      'Expected limit 2–100 and an optional 64-digit hexadecimal fingerprint.'
    );
  }
  const samples = await recentSamples(req.params.connectionId, Number(limit));
  res.json({
    success: true,
    data: buildWorkload(samples, fingerprint?.toLowerCase()),
  });
});

router.get('/optimization', async (req, res) => {
  const { connectionId } = req.params;
  const [schema, snapshots, samples] = await Promise.all([
    findSchemaMetadataByConnectionId(connectionId),
    recentSchemaSnapshots(connectionId),
    recentSamples(connectionId, 10),
  ]);
  res.json({
    success: true,
    data: optimizationReport(schema, snapshots, samples),
  });
});

export default router;
