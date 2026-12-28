import workloadRoutes from './workload.routes.js';
import queryExecutionRoutes from './query-execution.routes.js';
import express from 'express';

import { requireAuth } from '../middleware/auth.middleware.js';

import {
  validateRequest,
  validateUuidParams,
} from '../middleware/validate.middleware.js';

import {
  validateDatabaseConnection,
  validateCreateDatabaseConnection,
  validateConnectionEdit,
} from '../validators/database.validator.js';

import {
  verifyDatabaseConnection,
} from '../services/database-connection.service.js';


import {
  getSnapshots,
  getChanges,
} from '../controllers/schema-history.controller.js';

import {
  getIndexAnalysis,
} from '../controllers/index-intelligence.controller.js';

import {
  analyzeQuery,
} from '../controllers/query-performance.controller.js';

import {
  validateQueryPerformanceRequest,
} from '../validators/query-performance.validator.js';


import {
  getRelationships,
  getSummary,
  getObject,
} from '../controllers/schema-intelligence.controller.js';


import {
  createConnection,
  editConnection,
  getConnections,
  getConnection,
  deleteConnection,
  testSavedConnection,
} from '../controllers/database-connection.controller.js';

import {
  discoverSchema,
  getSchema,
} from '../controllers/schema-discovery.controller.js';

const router = express.Router();

// All database connection routes require authentication.
router.use(requireAuth);

// Test connection details before saving.
router.post(
  '/database/connections/validate',
  validateRequest(validateDatabaseConnection),
  async (req, res) => {
    const result = await verifyDatabaseConnection(req.body);

    return res.status(200).json({
      success: true,
      message: 'Database connection verified successfully.',
      data: result,
    });
  }
);

// Create a connection under a project.
router.post(
  '/projects/:projectId/connections',
  validateUuidParams('projectId'),
  validateRequest(validateCreateDatabaseConnection),
  createConnection
);

// List all connections belonging to a project.
router.get(
  '/projects/:projectId/connections',
  validateUuidParams('projectId'),
  getConnections
);

// Get one connection belonging to a project.
router.get(
  '/projects/:projectId/connections/:connectionId',
  validateUuidParams('projectId', 'connectionId'),
  getConnection
);

router.patch(
  '/projects/:projectId/connections/:connectionId',
  validateUuidParams('projectId', 'connectionId'),
  validateRequest(validateConnectionEdit),
  editConnection
);

// Delete a connection belonging to a project.
router.delete(
  '/projects/:projectId/connections/:connectionId',
  validateUuidParams('projectId', 'connectionId'),
  deleteConnection
);

router.post(
  '/projects/:projectId/connections/:connectionId/test',
  validateUuidParams('projectId', 'connectionId'),
  testSavedConnection
);

// Discover and persist schema metadata.
router.post(
  '/projects/:projectId/connections/:connectionId/schema/discover',
  validateUuidParams('projectId', 'connectionId'),
  discoverSchema
);

// Retrieve previously discovered schema metadata.
router.get(
  '/projects/:projectId/connections/:connectionId/schema',
  validateUuidParams('projectId', 'connectionId'),
  getSchema
);


/**
 * Retrieve the schema relationship graph.
 */
router.get(
  '/projects/:projectId/connections/:connectionId/schema/relationships',
  validateUuidParams('projectId', 'connectionId'),
  getRelationships
);

/**
 * Retrieve the schema structural summary.
 */
router.get(
  '/projects/:projectId/connections/:connectionId/schema/summary',
  validateUuidParams('projectId', 'connectionId'),
  getSummary
);

/**
 * Retrieve metadata for one table or view.
 */
router.get(
  '/projects/:projectId/connections/:connectionId/schema/object',
  validateUuidParams('projectId', 'connectionId'),
  getObject
);


/**
 * Retrieve schema snapshot history.
 */
router.get(
  '/projects/:projectId/connections/:connectionId/schema/snapshots',
  validateUuidParams('projectId', 'connectionId'),
  getSnapshots
);

/**
 * Compare schema snapshots.
 */
router.get(
  '/projects/:projectId/connections/:connectionId/schema/changes',
  validateUuidParams('projectId', 'connectionId'),
  getChanges
);

/**
 * Analyze indexes and foreign-key index coverage.
 */
router.get(
  '/projects/:projectId/connections/:connectionId/schema/index-intelligence',
  validateUuidParams('projectId', 'connectionId'),
  getIndexAnalysis
);

/**
 * Analyze a SELECT query using the MySQL execution plan.
 */
router.post(
  '/projects/:projectId/connections/:connectionId/query-performance/analyze',
  validateUuidParams('projectId', 'connectionId'),
  validateRequest(validateQueryPerformanceRequest),
  analyzeQuery
);

router.use(
  '/projects/:projectId/connections/:connectionId',
  validateUuidParams('projectId', 'connectionId'),
  queryExecutionRoutes
);

router.use(
  '/projects/:projectId/connections/:connectionId',
  validateUuidParams('projectId', 'connectionId'),
  workloadRoutes
);

export default router;
