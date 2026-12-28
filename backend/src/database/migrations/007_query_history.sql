CREATE TABLE query_history (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  connection_id UUID NOT NULL REFERENCES database_connections(id) ON DELETE CASCADE,
  query_id TEXT NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  summary JSONB NOT NULL
);
CREATE INDEX query_history_recent ON query_history(connection_id, id DESC);
ALTER TABLE query_history ENABLE ROW LEVEL SECURITY;
