/**
 * Generate src/integrations/supabase/types.ts from the migrations.
 *
 *   npm run db:types            write the file
 *   npm run db:types -- --check exit 1 if the file is not what the migrations produce
 *   npm run db:types -- --out x write somewhere else
 *
 * Boots PGlite with the test shim and every file in supabase/migrations (the
 * same path the SQL tests and the offline demo take), reads the catalog and
 * prints the `Database` type in the shape the Supabase CLI writes (tables,
 * views, functions, enums, the helper types and `Constants`). No Docker, no
 * network, no Supabase project. Never hand-edit types.ts: change SQL, run this.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestDatabase } from './db-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DEFAULT_OUT = path.join(ROOT, 'src', 'integrations', 'supabase', 'types.ts');
const SCHEMA = 'public';
const WIDTH = 80;
const CR = String.fromCharCode(13);
const collator = new Intl.Collator('en');
const byName = (a, b) => collator.compare(a.name, b.name);

// ---------------------------------------------------------------- type nodes
// A tiny layout model: obj (object type literal), arr (T[]), union, raw text.
// `multi` marks an object that is always printed on several lines (the CLI
// writes Row/Insert/Update/Relationships/Returns that way).
const raw = (text) => ({ k: 'raw', text });
const obj = (fields, multi = false) => ({ k: 'obj', fields, multi });
const arr = (node) => ({ k: 'arr', node });
const union = (nodes) => ({ k: 'union', nodes });
const field = (key, node, optional = false) => ({ key, node, optional });

function flat(node) {
  switch (node.k) {
    case 'raw': return node.text;
    case 'arr': {
      const inner = flat(node.node);
      if (inner === null) return null;
      return `${node.node.k === 'union' ? `(${inner})` : inner}[]`;
    }
    case 'union': return node.nodes.map(flat).join(' | ');
    case 'obj':
      if (node.multi) return null;
      if (!node.fields.length) return '{}';
      {
        const parts = [];
        for (const f of node.fields) {
          const v = flat(f.node);
          if (v === null) return null;
          parts.push(`${f.key}${f.optional ? '?' : ''}: ${v}`);
        }
        return `{ ${parts.join('; ')} }`;
      }
  }
  return null;
}

/** Print `node` that starts after `prefix` on a line indented by `indent`. */
function print(node, indent, prefix) {
  const one = flat(node);
  if (one !== null && indent.length + prefix.length + one.length <= WIDTH && !one.includes('\n')) return one;
  const pad = indent + '  ';
  switch (node.k) {
    case 'raw': return node.text;
    case 'arr': return `${print(node.node, indent, prefix)}[]`;
    case 'union':
      return node.nodes.map((n) => `\n${pad}| ${print(n, pad + '  ', '| ')}`).join('');
    case 'obj': {
      if (!node.fields.length) return '{}';
      const lines = node.fields.map((f) => {
        const pre = `${f.key}${f.optional ? '?' : ''}: `;
        return `${pad}${pre}${print(f.node, pad, pre)}`;
      });
      return `{\n${lines.join('\n')}\n${indent}}`;
    }
  }
  return '';
}

// ------------------------------------------------------------- catalog reads
async function readCatalog(db) {
  const q = async (sql, params) => (await db.query(sql, params)).rows;

  const enums = await q(`
    SELECT t.typname AS name, array_agg(e.enumlabel ORDER BY e.enumsortorder) AS labels
      FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
     WHERE t.typnamespace = $1::regnamespace
     GROUP BY t.typname ORDER BY t.typname`, [SCHEMA]);

  const relations = await q(`
    SELECT c.oid, c.relname AS name, c.relkind AS kind,
           pg_relation_is_updatable(c.oid::regclass, false) AS upd
      FROM pg_class c
     WHERE c.relnamespace = $1::regnamespace AND c.relkind IN ('r','p','v','m')
     ORDER BY c.relname`, [SCHEMA]);

  const columns = await q(`
    SELECT a.attrelid AS relid, a.attnum AS num, a.attname AS name, a.attnotnull AS notnull,
           a.atthasdef AS hasdef, a.attidentity AS identity, a.attgenerated AS generated,
           t.typname AS type, t.typtype AS typtype, t.typcategory AS cat,
           et.typname AS elemtype, et.typtype AS elemtyptype,
           tn.nspname AS typschema, etn.nspname AS elemschema
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_type t ON t.oid = a.atttypid
      JOIN pg_namespace tn ON tn.oid = t.typnamespace
      LEFT JOIN pg_type et ON et.oid = t.typelem AND t.typcategory = 'A'
      LEFT JOIN pg_namespace etn ON etn.oid = et.typnamespace
     WHERE c.relnamespace = $1::regnamespace AND c.relkind IN ('r','p','v','m','c')
       AND a.attnum > 0 AND NOT a.attisdropped
     ORDER BY a.attrelid, a.attnum`, [SCHEMA]);

  const fkeys = await q(`
    SELECT con.conname AS name, con.conrelid AS relid, con.confrelid AS frelid,
           con.conkey AS cols, con.confkey AS fcols,
           src.relname AS src, dst.relname AS dst, dstn.nspname AS dstschema
      FROM pg_constraint con
      JOIN pg_class src ON src.oid = con.conrelid
      JOIN pg_class dst ON dst.oid = con.confrelid
      JOIN pg_namespace dstn ON dstn.oid = dst.relnamespace
     WHERE con.contype = 'f' AND src.relnamespace = $1::regnamespace`, [SCHEMA]);

  const uniques = await q(`
    SELECT con.conrelid AS relid, con.conkey AS cols
      FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
     WHERE con.contype IN ('p','u') AND c.relnamespace = $1::regnamespace`, [SCHEMA]);

  // View column → base column, from the rewrite rule (what PostgREST and the
  // Supabase type generator use to give views their tables' relationships).
  const rules = await q(`
    SELECT r.ev_class AS relid, r.ev_action::text AS action
      FROM pg_rewrite r JOIN pg_class c ON c.oid = r.ev_class
     WHERE c.relnamespace = $1::regnamespace AND c.relkind IN ('v','m') AND r.rulename = '_RETURN'`, [SCHEMA]);

  const functions = await q(`
    SELECT p.oid, p.proname AS name, p.proargnames AS argnames, p.proargmodes AS argmodes,
           p.proallargtypes::oid[] AS allargtypes, p.proargtypes::oid[] AS argtypes,
           p.pronargdefaults AS ndefaults, p.proretset AS retset, p.prorettype AS rettype,
           rt.typname AS rettypname, rt.typtype AS rettyptype, rt.typrelid AS retrelid,
           rtn.nspname AS retschema, p.prokind AS kind
      FROM pg_proc p
      JOIN pg_type rt ON rt.oid = p.prorettype
      JOIN pg_namespace rtn ON rtn.oid = rt.typnamespace
     WHERE p.pronamespace = $1::regnamespace
       AND NOT EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
     ORDER BY p.proname, p.oid`, [SCHEMA]);

  const types = await q(`
    SELECT t.oid, t.typname AS name, t.typtype AS typtype, t.typcategory AS cat, t.typrelid AS relid,
           n.nspname AS schema, et.typname AS elemtype, et.typtype AS elemtyptype, en.nspname AS elemschema,
           et.typrelid AS elemrelid
      FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
      LEFT JOIN pg_type et ON et.oid = t.typelem AND t.typcategory = 'A'
      LEFT JOIN pg_namespace en ON en.oid = et.typnamespace`);

  const composites = await q(`
    SELECT t.typname AS name, t.typrelid AS relid FROM pg_type t
      JOIN pg_class c ON c.oid = t.typrelid
     WHERE t.typnamespace = $1::regnamespace AND t.typtype = 'c' AND c.relkind = 'c'
     ORDER BY t.typname`, [SCHEMA]);

  return { enums, relations, columns, fkeys, uniques, rules, functions, types, composites };
}

// ------------------------------------------------------------------ mapping
const STRINGY = new Set(['uuid', 'text', 'varchar', 'bpchar', 'char', 'name', 'citext', 'date', 'time', 'timetz',
  'timestamp', 'timestamptz', 'interval', 'inet', 'cidr', 'macaddr', 'bytea', 'tsvector', 'regclass', 'regproc',
  'regprocedure', 'regtype', 'oid', 'xml', 'bit', 'varbit', 'money']);
const NUMERIC = new Set(['int2', 'int4', 'int8', 'float4', 'float8', 'numeric']);

function makeMapper(cat) {
  const enumNames = new Set(cat.enums.map((e) => e.name));
  const relById = new Map(cat.relations.map((r) => [r.oid, r]));
  const compositeNames = new Set(cat.composites.map((c) => c.name));
  function base(name, typtype, schema, relid) {
    if (schema === SCHEMA && enumNames.has(name)) return `Database["${SCHEMA}"]["Enums"]["${name}"]`;
    if (name === 'bool') return 'boolean';
    if (NUMERIC.has(name)) return 'number';
    if (name === 'json' || name === 'jsonb') return 'Json';
    if (name === 'void') return 'undefined';
    if (name === 'record') return 'Record<string, unknown>';
    if (STRINGY.has(name)) return 'string';
    if (typtype === 'c' && schema === SCHEMA) {
      const rel = relById.get(relid);
      if (rel) return `Database["${SCHEMA}"]["${rel.kind === 'v' || rel.kind === 'm' ? 'Views' : 'Tables'}"]["${rel.name}"]["Row"]`;
      if (compositeNames.has(name)) return `Database["${SCHEMA}"]["CompositeTypes"]["${name}"]`;
    }
    return 'unknown';
  }
  return {
    column(c) {
      if (c.cat === 'A') return `${base(c.elemtype, c.elemtyptype, c.elemschema)}[]`;
      return base(c.type, c.typtype, c.typschema);
    },
    typeOid(oid) {
      const t = cat.types.find((x) => x.oid === oid);
      if (!t) return 'unknown';
      if (t.cat === 'A') return `${base(t.elemtype, t.elemtyptype, t.elemschema, t.elemrelid)}[]`;
      return base(t.name, t.typtype, t.schema, t.relid);
    },
  };
}

// ----------------------------------------------------------- relationships
function relationships(cat) {
  const relById = new Map(cat.relations.map((r) => [r.oid, r]));
  const colName = new Map(cat.columns.map((c) => [`${c.relid}:${c.num}`, c.name]));
  const uniqueSets = cat.uniques.map((u) => ({ relid: u.relid, cols: [...u.cols].map(Number).sort((a, b) => a - b).join(',') }));
  const isUnique = (relid, cols) => {
    const key = [...cols].map(Number).sort((a, b) => a - b).join(',');
    return uniqueSets.some((u) => u.relid === relid && u.cols === key);
  };

  // view column maps: for each view, base (relid,attnum) → view column name
  const viewCols = [];
  for (const r of cat.rules) {
    const re = /:resno (\d+) :resname (\S+) :ressortgroupref \d+ :resorigtbl (\d+) :resorigcol (\d+)/g;
    let m;
    while ((m = re.exec(r.action))) {
      const [, , resname, origtbl, origcol] = m;
      if (origtbl !== '0') viewCols.push({ view: r.relid, name: resname, base: Number(origtbl), col: Number(origcol) });
    }
  }
  const viewsExposing = (relid, cols) => {
    const out = [];
    const views = [...new Set(viewCols.map((v) => v.view))];
    for (const v of views) {
      const names = cols.map((c) => viewCols.find((x) => x.view === v && x.base === relid && x.col === Number(c))?.name);
      if (names.every(Boolean)) out.push({ view: v, names });
    }
    return out;
  };

  const rels = [];
  for (const fk of cat.fkeys) {
    if (fk.dstschema !== SCHEMA) continue;
    const srcCols = fk.cols.map((c) => colName.get(`${fk.relid}:${c}`));
    const dstCols = fk.fcols.map((c) => colName.get(`${fk.frelid}:${c}`));
    const oneToOne = isUnique(fk.relid, fk.cols);
    const sources = [{ relid: fk.relid, names: srcCols }, ...viewsExposing(fk.relid, fk.cols).map((v) => ({ relid: v.view, names: v.names }))];
    const targets = [{ relid: fk.frelid, names: dstCols }, ...viewsExposing(fk.frelid, fk.fcols).map((v) => ({ relid: v.view, names: v.names }))];
    for (const s of sources) {
      for (const t of targets) {
        rels.push({
          relation: relById.get(s.relid)?.name,
          foreignKeyName: fk.name, columns: s.names, isOneToOne: oneToOne,
          referencedRelation: relById.get(t.relid)?.name, referencedColumns: t.names,
        });
      }
    }
  }
  return rels;
}

// ------------------------------------------------------------------- output
function relNode(list) {
  return raw(list.length
    ? `[\n${list.map((r) => [
      '          {',
      `            foreignKeyName: ${JSON.stringify(r.foreignKeyName)}`,
      `            columns: [${r.columns.map((c) => JSON.stringify(c)).join(', ')}]`,
      `            isOneToOne: ${r.isOneToOne}`,
      `            referencedRelation: ${JSON.stringify(r.referencedRelation)}`,
      `            referencedColumns: [${r.referencedColumns.map((c) => JSON.stringify(c)).join(', ')}]`,
      '          },',
    ].join('\n')).join('\n')}\n        ]`
    : '[]');
}

function generate(cat) {
  const map = makeMapper(cat);
  const rels = relationships(cat);
  const colsOf = (relid) => cat.columns.filter((c) => c.relid === relid).sort(byName);
  const relsOf = (name) => rels.filter((r) => r.relation === name)
    .sort((a, b) => (a.foreignKeyName < b.foreignKeyName ? -1 : a.foreignKeyName > b.foreignKeyName ? 1
      : a.referencedRelation < b.referencedRelation ? -1 : a.referencedRelation > b.referencedRelation ? 1 : 0));

  const entry = (rel, isView) => {
    const cols = colsOf(rel.oid);
    const t = (c) => map.column(c);
    const rowNull = (c) => isView || !c.notnull;
    const row = obj(cols.map((c) => field(c.name, raw(`${t(c)}${rowNull(c) ? ' | null' : ''}`))), true);
    const gen = (c) => c.identity === 'a';
    const ins = obj(cols.map((c) => gen(c)
      ? field(c.name, raw('never'), true)
      : field(c.name, raw(`${t(c)}${rowNull(c) ? ' | null' : ''}`), isView || !c.notnull || c.hasdef || c.identity !== '')), true);
    const upd = obj(cols.map((c) => gen(c)
      ? field(c.name, raw('never'), true)
      : field(c.name, raw(`${t(c)}${rowNull(c) ? ' | null' : ''}`), true)), true);
    const fields = [field('Row', row)];
    const updatable = !isView || (rel.upd & 28) !== 0;
    if (updatable) fields.push(field('Insert', ins), field('Update', upd));
    fields.push(field('Relationships', relNode(relsOf(rel.name))));
    return obj(fields, true);
  };

  const tables = cat.relations.filter((r) => r.kind === 'r' || r.kind === 'p');
  const views = cat.relations.filter((r) => r.kind === 'v' || r.kind === 'm');
  const relByOid = new Map(cat.relations.map((r) => [r.oid, r]));

  // functions
  const fnGroups = new Map();
  for (const f of cat.functions) {
    if (f.kind !== 'f') continue;
    if (['trigger', 'event_trigger', 'internal', 'language_handler', 'fdw_handler', 'index_am_handler', 'table_am_handler'].includes(f.rettypname)) continue;
    const allTypes = f.allargtypes ?? f.argtypes ?? [];
    const modes = f.argmodes ?? allTypes.map(() => 'i');
    const names = f.argnames ?? [];
    const inArgs = [];
    const outCols = [];
    allTypes.forEach((oid, i) => {
      const mode = modes[i];
      if (mode === 'i' || mode === 'b' || mode === 'v') inArgs.push({ name: names[i] ?? '', oid });
      if (mode === 'o' || mode === 'b' || mode === 't') outCols.push({ name: names[i] ?? '', oid });
    });
    if (inArgs.some((a) => !a.name) && inArgs.length > 0) {
      // unnamed args: the CLI skips functions it cannot call by name, except a single unnamed json/text arg
      if (!(inArgs.length === 1)) continue;
    }
    const firstDefault = inArgs.length - (f.ndefaults ?? 0);
    const argFields = inArgs.map((a, i) => ({ ...a, optional: i >= firstDefault }))
      .sort(byName);
    const args = argFields.length
      ? (argFields.length === 1 && !argFields[0].name
        ? obj([field('""', raw(map.typeOid(argFields[0].oid)))])
        : obj(argFields.map((a) => field(a.name, raw(map.typeOid(a.oid)), a.optional))))
      : raw('never');

    let ret;
    let setof = null;
    if (outCols.length) {
      const cols = [...outCols].sort(byName);
      const o = obj(cols.map((c) => field(c.name, raw(map.typeOid(c.oid)))), true);
      ret = f.retset ? arr(o) : o;
    } else if (f.rettyptype === 'c' && f.retschema === SCHEMA && relByOid.get(f.retrelid)) {
      const rel = relByOid.get(f.retrelid);
      const cols = colsOf(rel.oid);
      const isView = rel.kind === 'v' || rel.kind === 'm';
      const o = obj(cols.map((c) => field(c.name, raw(`${map.column(c)}${isView || !c.notnull ? ' | null' : ''}`))), true);
      ret = f.retset ? arr(o) : o;
      setof = obj([
        field('from', raw('"*"')), field('to', raw(JSON.stringify(rel.name))),
        field('isOneToOne', raw(String(!f.retset))), field('isSetofReturn', raw(String(f.retset))),
      ], true);
    } else {
      const t = map.typeOid(f.rettype);
      ret = raw(f.retset ? `${t}[]` : t);
    }
    const fields = [field('Args', args), field('Returns', ret)];
    if (setof) fields.push(field('SetofOptions', setof));
    const node = obj(fields);
    if (!fnGroups.has(f.name)) fnGroups.set(f.name, []);
    fnGroups.get(f.name).push(node);
  }

  const out = [];
  out.push(`export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  ${SCHEMA}: {`);
  const section = (title, items) => {
    if (!items.length) return `    ${title}: {\n      [_ in never]: never\n    }`;
    return `    ${title}: {\n${items.join('\n')}\n    }`;
  };
  out.push(section('Tables', tables.map((r) => `      ${r.name}: ${print(entry(r, false), '      ', `${r.name}: `)}`)));
  out.push(section('Views', views.map((r) => `      ${r.name}: ${print(entry(r, true), '      ', `${r.name}: `)}`)));
  const fnLines = [...fnGroups.keys()].sort(collator.compare).map((name) => {
    const nodes = fnGroups.get(name);
    const node = nodes.length === 1 ? nodes[0] : union(nodes);
    return `      ${name}: ${print(node, '      ', `${name}: `)}`;
  });
  out.push(section('Functions', fnLines));
  out.push(section('Enums', cat.enums.map((e) => {
    const n = union(e.labels.map((l) => raw(JSON.stringify(l))));
    return `      ${e.name}: ${print(n, '      ', `${e.name}: `)}`;
  })));
  out.push(section('CompositeTypes', cat.composites.map((c) => {
    const cols = colsOf(c.relid);
    return `      ${c.name}: ${print(obj(cols.map((x) => field(x.name, raw(`${map.column(x)} | null`))), true), '      ', `${c.name}: `)}`;
  })));
  out.push('  }\n}\n');

  const helpers = readFileSync(path.join(HERE, 'gen-db-types.helpers.ts.txt'), 'utf8').split(CR).join(''); // git may check it out with CRLF
  out.push(helpers.trimEnd() + '\n');

  const enumConst = cat.enums.map((e) => {
    const inline = `      ${e.name}: [${e.labels.map((l) => JSON.stringify(l)).join(', ')}],`;
    if (inline.length <= WIDTH) return inline;
    return `      ${e.name}: [\n${e.labels.map((l) => `        ${JSON.stringify(l)},`).join('\n')}\n      ],`;
  });
  out.push(`export const Constants = {
  ${SCHEMA}: {
    Enums: {${enumConst.length ? `\n${enumConst.join('\n')}\n    ` : ''}},
  },
} as const
`);
  return out.join('\n').replace(/: \n/g, ':\n');
}

/** The types.ts text for a database that already has the migrations applied. */
export async function generateDbTypes(db) {
  return generate(await readCatalog(db));
}

export const TYPES_PATH = DEFAULT_OUT;

// --------------------------------------------------------------------- main
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  const check = argv.includes('--check');
  const outIdx = argv.indexOf('--out');
  const outPath = outIdx >= 0 ? path.resolve(argv[outIdx + 1]) : DEFAULT_OUT;

  const db = await createTestDatabase({ quiet: true });
  const text = await generateDbTypes(db);
  await db.close();

  if (check) {
    // git may check the file out with CRLF (core.autocrlf); compare the text, not the line ends.
    const current = readFileSync(outPath, 'utf8').split(CR).join('');
    if (current !== text) {
      console.error(`${path.relative(ROOT, outPath)} is out of date: run npm run db:types`);
      process.exit(1);
    }
    console.log(`${path.relative(ROOT, outPath)} is up to date`);
  } else {
    writeFileSync(outPath, text);
    console.log(`wrote ${path.relative(ROOT, outPath)}`);
  }
}
