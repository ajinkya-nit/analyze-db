import { Router } from 'express';
import { validateRequest } from '../middleware/validate.middleware.js';
import { validateQueryPerformanceRequest } from '../validators/query-performance.validator.js';
import { executeSelect } from '../services/query-execution.service.js';
import { recordObservation } from '../services/query-history.service.js';
import { recentObservations } from '../repositories/query-history.repository.js';
import { ownedCustomer } from '../services/customer-operation.service.js';
import { applyIndexRecommendation, setIndexPolicy, getIndexHistory, validateIndexOperation } from '../services/index-operation.service.js';

const router = Router({ mergeParams: true });
const scope = req => [req.params.projectId, req.user.id, req.params.connectionId];

router.post('/query-performance/execute', validateRequest(validateQueryPerformanceRequest), async (req, res) => {
  const data = await executeSelect(...scope(req), req.body.sql);
  res.json({ success: true, data: await recordObservation(req.params.connectionId, req.body.sql, data) });
});

router.get('/query-performance/history', async (req, res) => {
  const connection = await ownedCustomer(...scope(req));
  res.json({ success: true, data: await recentObservations(connection.id) });
});

router.patch('/index-policy', validateRequest(req => typeof req.body?.enabled === 'boolean' ? [] : ['enabled must be a boolean.']), async (req, res) => {
  const data = await setIndexPolicy(...scope(req), req.body.enabled);
  res.json({ success: true, data });
});

router.post('/index-operations', validateRequest(req => validateIndexOperation(req.body)), async (req, res) => {
  const data = await applyIndexRecommendation(...scope(req), req.body);
  res.json({ success: true, data });
});

router.get('/index-operations', async (req, res) => {
  const data = await getIndexHistory(...scope(req));
  res.json({ success: true, data });
});

export default router;
