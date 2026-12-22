-- Run once in a disposable adb_fixture database. Set @fixture_password in this session.
CREATE TABLE customers (id INT PRIMARY KEY, email_verified TINYINT NOT NULL, created_at DATETIME);
INSERT INTO customers
WITH RECURSIVE ids(n) AS (SELECT 0 UNION ALL SELECT n+1 FROM ids WHERE n<999)
SELECT n, MOD(n,100)=11, NOW() FROM ids;
ANALYZE TABLE customers;
ANALYZE TABLE customers UPDATE HISTOGRAM ON email_verified;
SET @create_reader = CONCAT('CREATE USER ''reader''@''%'' IDENTIFIED BY ',QUOTE(@fixture_password));
PREPARE create_reader FROM @create_reader;
EXECUTE create_reader;
DEALLOCATE PREPARE create_reader;
GRANT SELECT, SHOW VIEW ON adb_fixture.* TO 'reader'@'%';
GRANT SELECT ON performance_schema.events_statements_summary_by_digest TO 'reader'@'%';
GRANT SELECT ON performance_schema.table_io_waits_summary_by_index_usage TO 'reader'@'%';
SET @create_optimizer = CONCAT('CREATE USER ''optimizer''@''%'' IDENTIFIED BY ',QUOTE(@fixture_password));
PREPARE create_optimizer FROM @create_optimizer;
EXECUTE create_optimizer;
DEALLOCATE PREPARE create_optimizer;
GRANT SELECT, SHOW VIEW, INDEX ON adb_fixture.* TO 'optimizer'@'%';
GRANT SELECT ON performance_schema.events_statements_summary_by_digest TO 'optimizer'@'%';
GRANT SELECT ON performance_schema.table_io_waits_summary_by_index_usage TO 'optimizer'@'%';
