ALTER TABLE database_connections
  ADD COLUMN allow_index_creation BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE index_operations (
  id UUID PRIMARY KEY,
  connection_id UUID NOT NULL REFERENCES database_connections(id) ON DELETE CASCADE,
  table_name TEXT NOT NULL,
  index_name TEXT NOT NULL,
  index_sql TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'applied', 'failed', 'unknown')),
  message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX index_operations_history
  ON index_operations(connection_id, started_at DESC);
CREATE UNIQUE INDEX index_operations_running_target
  ON index_operations(connection_id, table_name, index_name)
  WHERE status = 'running';
