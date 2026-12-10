-- Zigrus migration 0001
-- Creates the core Zomato restaurant tables in the default database.
--
-- Design notes:
--   * restaurants        - one row per restaurant (master data)
--   * restaurant_cuisines - exploded cuisine dimension (one row per
--                          restaurant x cuisine), built by the ETL loader
--   * cuisine_stats      - pre-aggregated cuisine analytics mart, refreshed
--                          by the ETL loader so analytics queries stay
--                          join-free and fast on the cluster
--   * schema_migrations  - migration ledger, written by the migration runner

CREATE TABLE IF NOT EXISTS restaurants (
  id STRING,
  restaurant_name STRING,
  restaurant_type STRING,
  rating DOUBLE,
  num_ratings INT,
  avg_cost_for_two INT,
  online_order STRING,
  table_booking STRING,
  cuisines STRING,
  area STRING,
  local_address STRING
)
COMMENT 'Zomato restaurant master data';

CREATE TABLE IF NOT EXISTS restaurant_cuisines (
  restaurant_id STRING,
  cuisine STRING
);

CREATE TABLE IF NOT EXISTS cuisine_stats (
  cuisine STRING,
  restaurant_count INT,
  avg_rating DOUBLE,
  avg_cost_for_two DOUBLE
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  version STRING,
  name STRING,
  applied_at STRING
);
