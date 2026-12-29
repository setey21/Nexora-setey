import { createHash } from 'node:crypto';

export const TEST_SCHEMA_BASELINE_TABLE = 'public.nexora_schema_baselines';
export const TEST_SCHEMA_BASELINE_ID = 1;
export const TEST_SCHEMA_BASELINE_VERSION = '017';
export const TEST_SCHEMA_BASELINE_KIND = 'observed_schema_snapshot_not_migration_history';

export const TEST_SCHEMA_BASELINE_DDL = `
  CREATE TABLE public.nexora_schema_baselines (
    baseline_id SMALLINT PRIMARY KEY CHECK (baseline_id = 1),
    baseline_kind TEXT NOT NULL
      CHECK (baseline_kind = '${TEST_SCHEMA_BASELINE_KIND}'),
    baseline_version TEXT NOT NULL
      CHECK (baseline_version ~ '^[0-9]+$'),
    database_name TEXT NOT NULL,
    neon_project_id TEXT NOT NULL,
    neon_branch_id TEXT NOT NULL,
    schema_fingerprint CHAR(64) NOT NULL
      CHECK (schema_fingerprint ~ '^[0-9a-f]{64}$'),
    schema_manifest JSONB NOT NULL
      CHECK (jsonb_typeof(schema_manifest) = 'object'),
    catalog_fingerprint CHAR(64) NOT NULL
      CHECK (catalog_fingerprint ~ '^[0-9a-f]{64}$'),
    catalog_manifest JSONB NOT NULL
      CHECK (jsonb_typeof(catalog_manifest) = 'array'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by TEXT NOT NULL
  )
`;

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map(key => [key, canonicalize(value[key])])
    );
  }
  return value;
}

export function canonicalJson(value) {
  return JSON.stringify(canonicalize(value));
}

export function fingerprintJson(value) {
  return createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex');
}

export function migrationCatalogManifest(migrations, throughVersion = TEST_SCHEMA_BASELINE_VERSION) {
  return migrations
    .filter(migration => Number(migration.version) <= Number(throughVersion))
    .map(({ version, filename, checksum }) => ({ version, filename, checksum }));
}

export function observedBaselineMatches(row, {
  identity,
  catalog,
  schemaManifest,
  requireUnchangedSchema = false
}) {
  if (!row
    || row.baseline_id !== TEST_SCHEMA_BASELINE_ID
    || row.baseline_kind !== TEST_SCHEMA_BASELINE_KIND
    || row.baseline_version !== TEST_SCHEMA_BASELINE_VERSION
    || row.database_name !== identity.database_name
    || row.neon_project_id !== identity.project_id
    || row.neon_branch_id !== identity.branch_id) {
    return false;
  }

  const schemaFingerprint = row.schema_fingerprint.trim();
  const catalogFingerprint = row.catalog_fingerprint.trim();
  return fingerprintJson(row.schema_manifest) === schemaFingerprint
    && fingerprintJson(row.catalog_manifest) === catalogFingerprint
    && fingerprintJson(row.catalog_manifest) === fingerprintJson(catalog)
    && (!requireUnchangedSchema
      || fingerprintJson(schemaManifest) === schemaFingerprint);
}

export async function collectSchemaManifest(client) {
  const queries = {
    schemas: `
      SELECT n.nspname::text AS name,
             r.rolname::text AS owner,
             COALESCE(n.nspacl::text, '') AS acl
      FROM pg_namespace n
      JOIN pg_roles r ON r.oid = n.nspowner
      WHERE n.nspname <> 'information_schema'
        AND n.nspname NOT LIKE 'pg_%'
      ORDER BY n.nspname
    `,
    relations: `
      SELECT n.nspname::text AS schema,
             c.relname::text AS name,
             c.relkind::text AS kind,
             c.relpersistence::text AS persistence,
             owner.rolname::text AS owner,
             c.relrowsecurity AS rls_enabled,
             c.relforcerowsecurity AS rls_forced,
             c.relispartition AS is_partition,
             CASE WHEN c.relkind IN ('v', 'm')
               THEN pg_get_viewdef(c.oid, false) END AS view_definition,
             CASE WHEN c.relkind = 'p'
               THEN pg_get_partkeydef(c.oid) END AS partition_key,
             pg_get_expr(c.relpartbound, c.oid, false) AS partition_bound,
             COALESCE(c.relacl::text, '') AS acl
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_roles owner ON owner.oid = c.relowner
      WHERE n.nspname <> 'information_schema'
        AND n.nspname NOT LIKE 'pg_%'
        AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
        AND NOT (n.nspname = 'public' AND c.relname = 'nexora_schema_baselines')
      ORDER BY n.nspname, c.relname, c.relkind
    `,
    columns: `
      SELECT n.nspname::text AS schema,
             c.relname::text AS relation,
             a.attnum AS position,
             a.attname::text AS name,
             format_type(a.atttypid, a.atttypmod) AS data_type,
             a.attnotnull AS not_null,
             pg_get_expr(d.adbin, d.adrelid, false) AS default_expression,
             a.attidentity::text AS identity_kind,
             a.attgenerated::text AS generated_kind,
             COALESCE(collation_ns.nspname || '.' || coll.collname, '') AS collation,
             COALESCE(a.attacl::text, '') AS acl
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
      LEFT JOIN pg_collation coll ON coll.oid = a.attcollation AND a.attcollation <> 0
      LEFT JOIN pg_namespace collation_ns ON collation_ns.oid = coll.collnamespace
      WHERE n.nspname <> 'information_schema'
        AND n.nspname NOT LIKE 'pg_%'
        AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
        AND a.attnum > 0
        AND NOT a.attisdropped
        AND NOT (n.nspname = 'public' AND c.relname = 'nexora_schema_baselines')
      ORDER BY n.nspname, c.relname, a.attnum
    `,
    constraints: `
      SELECT source_ns.nspname::text AS schema,
             source.relname::text AS relation,
             c.conname::text AS name,
             c.contype::text AS kind,
             referenced_ns.nspname::text AS referenced_schema,
             referenced.relname::text AS referenced_relation,
             ARRAY(
               SELECT a.attname::text
               FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
               ORDER BY k.ord
             ) AS columns,
             CASE WHEN c.confrelid = 0 THEN ARRAY[]::text[] ELSE ARRAY(
               SELECT a.attname::text
               FROM unnest(c.confkey) WITH ORDINALITY k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum
               ORDER BY k.ord
             ) END AS referenced_columns,
             pg_get_constraintdef(c.oid, false) AS definition,
             c.condeferrable AS deferrable,
             c.condeferred AS initially_deferred,
             c.convalidated AS validated,
             c.confupdtype::text AS update_action,
             c.confdeltype::text AS delete_action
      FROM pg_constraint c
      JOIN pg_class source ON source.oid = c.conrelid
      JOIN pg_namespace source_ns ON source_ns.oid = source.relnamespace
      LEFT JOIN pg_class referenced ON referenced.oid = c.confrelid
      LEFT JOIN pg_namespace referenced_ns ON referenced_ns.oid = referenced.relnamespace
      WHERE source_ns.nspname <> 'information_schema'
        AND source_ns.nspname NOT LIKE 'pg_%'
        AND NOT (source_ns.nspname = 'public' AND source.relname = 'nexora_schema_baselines')
      ORDER BY source_ns.nspname, source.relname, c.conname
    `,
    indexes: `
      SELECT table_ns.nspname::text AS table_schema,
             table_rel.relname::text AS table_name,
             index_ns.nspname::text AS index_schema,
             index_rel.relname::text AS index_name,
             pg_get_indexdef(i.indexrelid, 0, false) AS definition,
             i.indisunique AS is_unique,
             i.indisprimary AS is_primary,
             i.indisvalid AS is_valid,
             i.indisready AS is_ready,
             pg_get_expr(i.indpred, i.indrelid, false) AS predicate
      FROM pg_index i
      JOIN pg_class table_rel ON table_rel.oid = i.indrelid
      JOIN pg_namespace table_ns ON table_ns.oid = table_rel.relnamespace
      JOIN pg_class index_rel ON index_rel.oid = i.indexrelid
      JOIN pg_namespace index_ns ON index_ns.oid = index_rel.relnamespace
      WHERE table_ns.nspname <> 'information_schema'
        AND table_ns.nspname NOT LIKE 'pg_%'
        AND NOT (table_ns.nspname = 'public' AND table_rel.relname = 'nexora_schema_baselines')
      ORDER BY table_ns.nspname, table_rel.relname, index_rel.relname
    `,
    policies: `
      SELECT schemaname::text AS schema,
             tablename::text AS table_name,
             policyname::text AS name,
             permissive::text AS permissive,
             to_jsonb(roles) AS roles,
             cmd::text AS command,
             COALESCE(qual, '') AS using_expression,
             COALESCE(with_check, '') AS check_expression
      FROM pg_policies
      WHERE schemaname <> 'information_schema'
        AND schemaname NOT LIKE 'pg_%'
      ORDER BY schemaname, tablename, policyname
    `,
    triggers: `
      SELECT n.nspname::text AS schema,
             relation.relname::text AS relation,
             trigger.tgname::text AS name,
             trigger.tgenabled::text AS enabled,
             pg_get_triggerdef(trigger.oid, false) AS definition
      FROM pg_trigger trigger
      JOIN pg_class relation ON relation.oid = trigger.tgrelid
      JOIN pg_namespace n ON n.oid = relation.relnamespace
      WHERE NOT trigger.tgisinternal
        AND n.nspname <> 'information_schema'
        AND n.nspname NOT LIKE 'pg_%'
      ORDER BY n.nspname, relation.relname, trigger.tgname
    `,
    rules: `
      SELECT n.nspname::text AS schema,
             relation.relname::text AS relation,
             rule.rulename::text AS name,
             pg_get_ruledef(rule.oid, false) AS definition
      FROM pg_rewrite rule
      JOIN pg_class relation ON relation.oid = rule.ev_class
      JOIN pg_namespace n ON n.oid = relation.relnamespace
      WHERE rule.rulename <> '_RETURN'
        AND n.nspname <> 'information_schema'
        AND n.nspname NOT LIKE 'pg_%'
      ORDER BY n.nspname, relation.relname, rule.rulename
    `,
    routines: `
      SELECT n.nspname::text AS schema,
             p.proname::text AS name,
             p.prokind::text AS kind,
             pg_get_function_identity_arguments(p.oid) AS identity_arguments,
             pg_get_functiondef(p.oid) AS definition,
             p.prosecdef AS security_definer,
             p.provolatile::text AS volatility,
             p.proisstrict AS strict,
             p.proparallel::text AS parallel,
             COALESCE(p.proconfig::text, '') AS configuration,
             COALESCE(p.proacl::text, '') AS acl
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname <> 'information_schema'
        AND n.nspname NOT LIKE 'pg_%'
        AND p.prokind IN ('f', 'p', 'w')
      ORDER BY n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)
    `,
    sequences: `
      SELECT n.nspname::text AS schema,
             c.relname::text AS name,
             owner.rolname::text AS owner,
             seq.seqstart AS start_value,
             seq.seqincrement AS increment_by,
             seq.seqmin AS min_value,
             seq.seqmax AS max_value,
             seq.seqcache AS cache_size,
             seq.seqcycle AS cycles
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_roles owner ON owner.oid = c.relowner
      JOIN pg_sequence seq ON seq.seqrelid = c.oid
      WHERE n.nspname <> 'information_schema'
        AND n.nspname NOT LIKE 'pg_%'
      ORDER BY n.nspname, c.relname
    `,
    types: `
      SELECT n.nspname::text AS schema,
             t.typname::text AS name,
             t.typtype::text AS kind,
             CASE WHEN t.typtype = 'd'
               THEN format_type(t.typbasetype, t.typtypmod) END AS base_type,
             t.typnotnull AS not_null,
             t.typdefault AS default_expression,
             COALESCE((
               SELECT jsonb_agg(e.enumlabel::text ORDER BY e.enumsortorder)
               FROM pg_enum e WHERE e.enumtypid = t.oid
             ), '[]'::jsonb) AS enum_labels,
             COALESCE((
               SELECT jsonb_agg(pg_get_constraintdef(c.oid, false) ORDER BY c.conname)
               FROM pg_constraint c WHERE c.contypid = t.oid
             ), '[]'::jsonb) AS domain_constraints
      FROM pg_type t
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname <> 'information_schema'
        AND n.nspname NOT LIKE 'pg_%'
        AND t.typtype IN ('d', 'e', 'r')
      ORDER BY n.nspname, t.typname
    `,
    extensions: `
      SELECT e.extname::text AS name,
             e.extversion::text AS version,
             n.nspname::text AS schema
      FROM pg_extension e
      JOIN pg_namespace n ON n.oid = e.extnamespace
      ORDER BY e.extname
    `,
    defaultPrivileges: `
      SELECT owner.rolname::text AS owner,
             n.nspname::text AS schema,
             d.defaclobjtype::text AS object_type,
             COALESCE(d.defaclacl::text, '') AS acl
      FROM pg_default_acl d
      JOIN pg_roles owner ON owner.oid = d.defaclrole
      LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
      ORDER BY owner.rolname, n.nspname, d.defaclobjtype
    `,
    roleAttributes: `
      SELECT rolname::text AS name,
             rolsuper AS is_superuser,
             rolinherit AS inherit,
             rolcreaterole AS can_create_roles,
             rolcreatedb AS can_create_databases,
             rolcanlogin AS can_login,
             rolreplication AS replication,
             rolbypassrls AS bypass_rls,
             rolconnlimit AS connection_limit,
             COALESCE(rolconfig::text, '') AS configuration
      FROM pg_roles
      WHERE rolname !~ '^pg_'
      ORDER BY rolname
    `,
    roleMemberships: `
      SELECT granted.rolname::text AS granted_role,
             member.rolname::text AS member_role,
             grantor.rolname::text AS grantor,
             membership.admin_option,
             membership.inherit_option,
             membership.set_option
      FROM pg_auth_members membership
      JOIN pg_roles granted ON granted.oid = membership.roleid
      JOIN pg_roles member ON member.oid = membership.member
      JOIN pg_roles grantor ON grantor.oid = membership.grantor
      WHERE granted.rolname !~ '^pg_' OR member.rolname !~ '^pg_'
      ORDER BY granted.rolname, member.rolname, grantor.rolname
    `
  };

  const manifest = { format: 'nexora-schema-snapshot-v1' };
  for (const [key, sql] of Object.entries(queries)) {
    const result = await client.query(sql);
    manifest[key] = result.rows;
  }
  return canonicalize(manifest);
}

function normalizeIdentifier(value) {
  return value.replace(/^"|"$/g, '').replace(/""/g, '"').toLowerCase();
}

function qualifyIdentifier(value, defaultSchema = 'public') {
  const parts = value.split('.').map(normalizeIdentifier);
  return parts.length === 1 ? `${defaultSchema}.${parts[0]}` : `${parts[0]}.${parts[1]}`;
}

function splitTopLevel(sql) {
  const items = [];
  let start = 0;
  let depth = 0;
  let singleQuoted = false;
  let doubleQuoted = false;
  for (let index = 0; index < sql.length; index += 1) {
    const character = sql[index];
    const next = sql[index + 1];
    if (singleQuoted) {
      if (character === "'" && next === "'") {
        index += 1;
      } else if (character === "'") {
        singleQuoted = false;
      }
      continue;
    }
    if (doubleQuoted) {
      if (character === '"' && next === '"') {
        index += 1;
      } else if (character === '"') {
        doubleQuoted = false;
      }
      continue;
    }
    if (character === "'") singleQuoted = true;
    else if (character === '"') doubleQuoted = true;
    else if (character === '(') depth += 1;
    else if (character === ')') depth -= 1;
    else if (character === ',' && depth === 0) {
      items.push(sql.slice(start, index).trim());
      start = index + 1;
    }
  }
  if (sql.slice(start).trim()) items.push(sql.slice(start).trim());
  return items;
}

function tableColumnNames(sql) {
  const match = sql.match(/^\s*(?:"([^"]+)"|([A-Za-z_]\w*))/);
  if (!match) return null;
  const name = normalizeIdentifier(match[1] || match[2]);
  if (['constraint', 'primary', 'unique', 'foreign', 'check', 'exclude'].includes(name)) {
    return null;
  }
  return name;
}

function extractCreateTableDefinitions(sql, expected) {
  const matcher = /\bCREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\.(?:"[^"]+"|[A-Za-z_][\w$]*))?)\s*\(/gi;
  for (const match of sql.matchAll(matcher)) {
    const table = qualifyIdentifier(match[1]);
    const opening = match.index + match[0].lastIndexOf('(');
    let depth = 1;
    let singleQuoted = false;
    let doubleQuoted = false;
    let closing = opening + 1;
    for (; closing < sql.length && depth > 0; closing += 1) {
      const character = sql[closing];
      const next = sql[closing + 1];
      if (singleQuoted) {
        if (character === "'" && next === "'") closing += 1;
        else if (character === "'") singleQuoted = false;
      } else if (doubleQuoted) {
        if (character === '"' && next === '"') closing += 1;
        else if (character === '"') doubleQuoted = false;
      } else if (character === "'") singleQuoted = true;
      else if (character === '"') doubleQuoted = true;
      else if (character === '(') depth += 1;
      else if (character === ')') depth -= 1;
    }
    expected.tables.add(table);
    const body = sql.slice(opening + 1, closing - 1);
    for (const definition of splitTopLevel(body)) {
      const column = tableColumnNames(definition);
      if (column) expected.columns.add(`${table}.${column}`);
      const constraint = definition.match(/^\s*CONSTRAINT\s+("?[\w$]+"?)/i);
      if (constraint) expected.constraints.add(`${table}.${normalizeIdentifier(constraint[1])}`);
    }
  }
}

export function extractMigrationSchemaObjects(migrations) {
  const expected = {
    tables: new Set(),
    columns: new Set(),
    constraints: new Set(),
    indexes: new Set(),
    sequences: new Set(),
    policies: new Set(),
    rlsTables: new Set()
  };

  for (const migration of migrations) {
    if (Number(migration.version) > Number(TEST_SCHEMA_BASELINE_VERSION)) continue;
    const sql = migration.sql;
    extractCreateTableDefinitions(sql, expected);

    for (const match of sql.matchAll(
      /\bALTER\s+TABLE(?:\s+ONLY)?\s+((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\.(?:"[^"]+"|[A-Za-z_][\w$]*))?)\b([\s\S]*?);/gi
    )) {
      const table = qualifyIdentifier(match[1]);
      for (const column of match[2].matchAll(
        /\bADD\s+COLUMN(?:\s+IF\s+NOT\s+EXISTS)?\s+("?[\w$]+"?)/gi
      )) {
        expected.columns.add(`${table}.${normalizeIdentifier(column[1])}`);
      }
      if (/\bENABLE\s+ROW\s+LEVEL\s+SECURITY\b/i.test(match[2])
        || /\bFORCE\s+ROW\s+LEVEL\s+SECURITY\b/i.test(match[2])) {
        expected.rlsTables.add(table);
      }
    }

    for (const match of sql.matchAll(
      /\bCREATE\s+(?:UNIQUE\s+)?INDEX(?:\s+IF\s+NOT\s+EXISTS)?\s+((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\.(?:"[^"]+"|[A-Za-z_][\w$]*))?)/gi
    )) {
      expected.indexes.add(qualifyIdentifier(match[1]));
    }
    for (const match of sql.matchAll(
      /\bCREATE\s+SEQUENCE(?:\s+IF\s+NOT\s+EXISTS)?\s+((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\.(?:"[^"]+"|[A-Za-z_][\w$]*))?)/gi
    )) {
      expected.sequences.add(qualifyIdentifier(match[1]));
    }
    for (const match of sql.matchAll(
      /\bADD\s+CONSTRAINT\s+("?[\w$]+"?)/gi
    )) {
      const prefix = sql.slice(0, match.index);
      const tableMatches = [...prefix.matchAll(
        /\bALTER\s+TABLE(?:\s+ONLY)?\s+((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\.(?:"[^"]+"|[A-Za-z_][\w$]*))?)/gi
      )];
      const table = tableMatches.at(-1)?.[1];
      if (table) {
        expected.constraints.add(`${qualifyIdentifier(table)}.${normalizeIdentifier(match[1])}`);
      }
    }
    for (const match of sql.matchAll(
      /\bCREATE\s+POLICY\s+("?[\w$]+"?)\s+ON\s+((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\.(?:"[^"]+"|[A-Za-z_][\w$]*))?)/gi
    )) {
      expected.policies.add(`${qualifyIdentifier(match[2])}.${normalizeIdentifier(match[1])}`);
    }
  }
  return Object.fromEntries(
    Object.entries(expected).map(([key, values]) => [key, [...values].sort()])
  );
}

export function compareSchemaToMigrationObjects(manifest, expected) {
  const actualTables = new Set(manifest.relations
    .filter(relation => ['r', 'p'].includes(relation.kind))
    .map(relation => `${relation.schema}.${relation.name}`));
  const actualColumns = new Set(manifest.columns
    .map(column => `${column.schema}.${column.relation}.${column.name}`));
  const actualConstraints = new Set(manifest.constraints
    .map(constraint => `${constraint.schema}.${constraint.relation}.${constraint.name}`));
  const actualIndexes = new Set(manifest.indexes
    .map(index => `${index.index_schema}.${index.index_name}`));
  const actualSequences = new Set(manifest.sequences
    .map(sequence => `${sequence.schema}.${sequence.name}`));
  const actualPolicies = new Set(manifest.policies
    .map(policy => `${policy.schema}.${policy.table_name}.${policy.name}`));
  const expectedTableSet = new Set(expected.tables);
  const expectedColumnSet = new Set(expected.columns);
  const expectedConstraintSet = new Set(expected.constraints);
  const expectedIndexSet = new Set(expected.indexes);
  const expectedSequenceSet = new Set(expected.sequences);
  const expectedPolicySet = new Set(expected.policies);
  const actualRlsTables = new Set(manifest.relations
    .filter(relation => relation.rls_enabled || relation.rls_forced)
    .map(relation => `${relation.schema}.${relation.name}`));
  const compare = (name, expectedValues, actualValues) => ({
    name,
    missing: expectedValues.filter(value => !actualValues.has(value))
  });

  return {
    missing: [
      compare('tables', expected.tables, actualTables),
      compare('columns', expected.columns, actualColumns),
      compare('constraints', expected.constraints, actualConstraints),
      compare('indexes', expected.indexes, actualIndexes),
      compare('sequences', expected.sequences, actualSequences),
      compare('policies', expected.policies, actualPolicies),
      compare('row-level-security', expected.rlsTables, actualRlsTables)
    ].filter(result => result.missing.length),
    additionalRelations: [...actualTables]
      .filter(value => !expectedTableSet.has(value))
      .sort(),
    additionalObjects: {
      columns: [...actualColumns].filter(value => !expectedColumnSet.has(value)).sort(),
      constraints: [...actualConstraints].filter(value => !expectedConstraintSet.has(value)).sort(),
      indexes: [...actualIndexes].filter(value => !expectedIndexSet.has(value)).sort(),
      sequences: [...actualSequences].filter(value => !expectedSequenceSet.has(value)).sort(),
      policies: [...actualPolicies].filter(value => !expectedPolicySet.has(value)).sort(),
      rowLevelSecurity: [...actualRlsTables]
        .filter(value => !expected.rlsTables.includes(value))
        .sort()
    },
    objectCounts: {
      schemas: manifest.schemas.length,
      relations: manifest.relations.length,
      columns: manifest.columns.length,
      constraints: manifest.constraints.length,
      indexes: manifest.indexes.length,
      policies: manifest.policies.length,
      routines: manifest.routines.length,
      sequences: manifest.sequences.length,
      types: manifest.types.length,
      roles: manifest.roleAttributes.length
    }
  };
}
