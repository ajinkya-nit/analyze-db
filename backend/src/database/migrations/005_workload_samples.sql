-- Cumulative MySQL counters. Store no SQL text or parameter values.
CREATE TABLE workload_samples (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  connection_id UUID NOT NULL REFERENCES database_connections(id) ON DELETE CASCADE,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  counters JSONB NOT NULL
);
CREATE INDEX workload_samples_recent ON workload_samples(connection_id, id DESC);
