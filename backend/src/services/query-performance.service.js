import {
  openPostgresCustomer,
  explainPostgres,
} from '../database/adapters/postgres-customer.adapter.js';
import { openCustomerDatabase } from '../database/customer-mysql.js';

import * as projectRepository from '../repositories/project.repository.js';

import * as connectionRepository from '../repositories/database-connection.repository.js';
import * as schemaMetadataRepository from '../repositories/schema-metadata.repository.js';

import { analyzeAdvancedQuery } from './advanced-query-intelligence.service.js';

import { decryptCredential } from '../utils/credential-encryption.js';

import { generateIndexCandidates } from './index-candidate.service.js';

import { scoreIndexCandidates } from './index-scoring.service.js';

import { explainSelectQuery } from '../database/adapters/mysql-query-plan.adapter.js';

import { analyzeQueryExecutionPlan } from './query-plan-analysis.service.js';

import ApiError from '../utils/ApiError.js';

import logger from '../config/logger.js';

/**
 * Analyze a SELECT query using the saved MySQL connection.
 */
export async function analyzeQueryPerformance(
  projectId,
  userId,
  connectionId,
  sql
) {
  const project = await projectRepository.findProjectById(projectId, userId);

  if (!project) {
    throw new ApiError(404, 'Project not found.');
  }

  const connection = await connectionRepository.findDatabaseConnectionById(
    connectionId,
    projectId
  );

  if (!connection) {
    throw new ApiError(404, 'Database connection not found.');
  }

  const postgres = connection.engine === 'postgresql';

  const credential =
    await connectionRepository.findDatabaseConnectionCredentialsById(
      connectionId,
      projectId
    );

  if (!credential?.password_encrypted) {
    throw new ApiError(500, 'Saved database credentials are unavailable.');
  }

  let stage = 'decrypt';
  let password;
  let externalConnection;

  try {
    password = decryptCredential(credential.password_encrypted);

    stage = 'connect';
    externalConnection = await (
      postgres ? openPostgresCustomer : openCustomerDatabase
    )({
      host: connection.host,
      port: Number(connection.port),
      user: connection.username,
      password,
      database: connection.database_name,
    });

    stage = 'explain';
    if (postgres)
      return await explainPostgres(
        externalConnection,
        sql,
        connection.database_name
      );
    const plan = await explainSelectQuery(externalConnection, sql);

    stage = 'plan';
    const analysis = analyzeQueryExecutionPlan(plan);

    stage = 'metadata';
    const schemaMetadata =
      await schemaMetadataRepository.findSchemaMetadataByConnectionId(
        connectionId
      );

    stage = 'recommendations';
    const advancedAnalysis = analyzeAdvancedQuery(sql, schemaMetadata);

    const indexCandidates = generateIndexCandidates({
      advancedAnalysis,
      schemaMetadata,
      executionPlan: analysis,
    });

    const scoredIndexCandidates = scoreIndexCandidates(indexCandidates);

    const indexRecommendations = {
      candidateCount: scoredIndexCandidates.length,

      recommendedCount: scoredIndexCandidates.filter(
        (candidate) => candidate.isRecommendedForReview
      ).length,

      candidates: scoredIndexCandidates,
    };

    advancedAnalysis.recommendations = scoredIndexCandidates.filter(
      (c) => c.isRecommendedForReview
    );
    advancedAnalysis.recommendationCount =
      advancedAnalysis.recommendations.length;
    logger.info(
      {
        connectionId,
        tableCount: analysis.tableCount,
        findingCount: analysis.findingCount,
        requestOperation: 'query_performance_analysis',
      },
      'Query execution plan analyzed'
    );

    return {
      databaseEngine: 'mysql',
      databaseName: connection.database_name,
      analysisMethod: 'EXPLAIN FORMAT=JSON',
      queryExecuted: false,

      executionPlan: analysis,

      advancedIntelligence: advancedAnalysis,

      indexRecommendations,
    };
  } catch (error) {
    logger.warn(
      {
        connectionId,
        stage,
        errorName: error.name,
        errorCode: error.code || 'UNKNOWN',
        requestOperation: 'query_performance_analysis',
      },
      'Query performance analysis failed'
    );

    if (error instanceof ApiError) {
      throw error;
    }

    if (
      ['42601', '42P01', '42703', '42501'].includes(error.code) ||
      error.code === 'ER_PARSE_ERROR' ||
      error.code === 'ER_BAD_FIELD_ERROR' ||
      error.code === 'ER_NO_SUCH_TABLE' ||
      error.code === 'ER_TABLEACCESS_DENIED_ERROR' ||
      error.code === 'ER_COLUMNACCESS_DENIED_ERROR'
    ) {
      throw new ApiError(
        422,
        'The database could not generate an execution plan. Check the SQL syntax, table names, column names, and database permissions.'
      );
    }

    if (
      error.code === 'ECONNRESET' ||
      error.code === 'ETIMEDOUT' ||
      error.code === 'PROTOCOL_SEQUENCE_TIMEOUT' ||
      error.code === 'PROTOCOL_CONNECTION_LOST'
    ) {
      throw new ApiError(
        504,
        'Query plan analysis timed out or the database connection was interrupted.'
      );
    }

    throw new ApiError(
      502,
      'Unable to analyze the query. Check the saved database connection and database availability.'
    );
  } finally {
    if (externalConnection) {
      try {
        await externalConnection.end();
      } catch {
        logger.warn(
          { connectionId },
          'Unable to close query analysis connection cleanly'
        );
      }
    }

    password = undefined;
  }
}
