-- Remove an unused duplicate feature-flag table from the preliminary scaffold.
-- The source platform uses platform_feature_flags; this table has no application references.
DROP TABLE IF EXISTS admin_feature_flags;
