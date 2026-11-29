#!/usr/bin/env node
/**
 * Sets a new database up as a restaurant pack (docs/new-restaurant-database.md).
 *
 *   node scripts/provision/cli.mjs check <pack>
 *       Is the pack's setup right? Says what is wrong in sentences.
 *
 *   node scripts/provision/cli.mjs sql <pack> --project-ref <ref>
 *       Writes supabase/provision/<pack>/provision.sql (venues, settings,
 *       floor, menu: apply it after the migrations) and functions.env (what
 *       the server functions are told). --project-url <address> instead of
 *       --project-ref for a project that is not at <ref>.supabase.co;
 *       --offline for none (the database then calls no function itself).
 *       --replace-menu <venue> loads that venue's menu again, before opening.
 *       --out <folder> writes somewhere else; --stdout prints the SQL.
 *
 *   node scripts/provision/cli.mjs menu-check <file.json|file.csv>
 *       Checks one menu file.
 *
 *   node scripts/provision/cli.mjs menu-import <file.csv> --out restaurants/<pack>/menu/<venue>.json
 *       Turns the filled-in spreadsheet template into the pack's menu file.
 *
 *   node scripts/provision/cli.mjs owner --email <address> [--project-url <address>]
 *       The first owner account. Without --project-url: prints the SQL that
 *       makes an account created in the dashboard the owner. With it: creates
 *       the account and makes it the owner, asking for the project's
 *       service_role key and a password without showing or keeping either.
 *
 * Nothing here connects to a database except `owner --project-url`, and no
 * key is ever written to a file or printed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const rel = (file) => path.relative(ROOT, file).replace(/\\/g, '/');

const args = process.argv.slice(2);
const command = args[0];
const flag = (name) => { const at = args.indexOf(name); return at === -1 ? undefined : args[at + 1]; };
const flags = (name) => args.flatMap((arg, i) => (arg === name && args[i + 1] ? [args[i + 1]] : []));
const has = (name) => args.includes(name);
const TAKES_VALUE = ['--project-ref', '--project-url', '--replace-menu', '--out', '--email'];
const positional = args.slice(1).filter((arg, i, rest) => !arg.startsWith('--') && !TAKES_VALUE.includes(rest[i - 1]));

function fail(message) {
  console.error(message);
  process.exit(1);
}

/**
 * The TypeScript this tool shares with the app (the generator, the checks)
 * and a pack's own files, bundled in memory and loaded: Node runs neither
 * the packs' extension-less imports nor their JSON imports by itself.
 */
async function load(source) {
  const result = await build({
    stdin: { contents: source, resolveDir: HERE, loader: 'ts', sourcefile: 'provision-entry.ts' },
    bundle: true, format: 'esm', platform: 'node', target: 'node18', write: false, logLevel: 'silent',
  }).catch((error) => fail(`Could not read the pack:\n${error.message}`));
  const code = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

const tools = () => load(`
  export { provisioningSql, SetupError } from './sql';
  export { checkSetup } from './check';
  export { checkMenu, countMenu, readMenuCsv } from './menu';
  export { functionSettingsFile } from './env';
`);

async function loadPack(id) {
  const dir = path.join(ROOT, 'restaurants', id ?? '');
  if (!id || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) || !existsSync(path.join(dir, 'pack.ts'))) {
    fail(`No restaurant pack "${id ?? ''}". A pack is a folder restaurants/<id>/ with a pack.ts. Usage: node scripts/provision/cli.mjs ${command} <pack>`);
  }
  // The pack's own setup, or the one every pack starts from.
  const setupFile = existsSync(path.join(dir, 'setup.ts')) ? `../../restaurants/${id}/setup` : '../../restaurants/_base/setup';
  const loaded = await load(`
    export { default as pack } from '../../restaurants/${id}/pack';
    export { default as setup } from '${setupFile}';
  `);
  return { pack: loaded.pack, setup: loaded.setup, hasSetup: setupFile.includes(`/${id}/`) };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * A menu that is still the spreadsheet template's example dishes, as
 * `npm run new` leaves it (scripts/pack/new.mjs, EXAMPLE_MENU): loading it
 * would put the example soup on a real restaurant's menu.
 */
const isExampleMenu = (menu) => /^Example dishes from scripts\/provision\/templates\b/.test(menu?.source ?? '');
const exampleMenuNote = (slug) => `note: ${slug}'s menu is still the example dishes of the spreadsheet template, not the restaurant's. `
  + 'Fill in its spreadsheet and import it first (docs/new-restaurant.md, "The menu").';

function menuLine(count) {
  const missing = [
    count.withoutBosnian && `${count.withoutBosnian} without a Bosnian name`,
    count.withoutArabic && `${count.withoutArabic} without an Arabic name`,
  ].filter(Boolean);
  return `${plural(count.categories, 'course')}, ${plural(count.sections, 'section')}, ${plural(count.items, 'dish', 'dishes')}`
    + `${missing.length ? `; ${missing.join(', ')} (Admin → Menu → Translate fills them in)` : ''}`
    + `${count.withoutPhoto ? `; ${count.withoutPhoto} without a photo` : ''}`
    + `${count.withoutCost ? `; ${count.withoutCost} without a cost (the owner can add costs in Admin → Menu)` : ''}`;
}

async function check() {
  const { pack, setup, hasSetup } = await loadPack(positional[0]);
  const { checkSetup, countMenu } = await tools();
  const problems = checkSetup(pack, setup);
  if (problems.length) fail(`restaurants/${pack.id} is not ready:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  console.log(`restaurants/${pack.id}: ready${hasSetup ? '' : ' (no setup.ts: every venue starts with the defaults, no floor and no menu)'}`);
  for (const [slug, venue] of Object.entries(pack.venues)) {
    const start = setup.venues?.[slug] ?? {};
    const tables = (start.floor ?? []).reduce((n, section) => n + section.tables.length, 0);
    console.log(`  ${venue.name} (${slug}): ${start.mode === 'menu-only' ? 'menu only' : 'takes orders'}, ${start.reservations ? 'reservations on' : 'no reservations'}, `
      + `${tables ? `${plural(tables, 'table')} in ${plural(start.floor.length, 'section')}` : 'no floor (Admin → Tables)'}`);
    console.log(`    menu: ${start.menu ? menuLine(countMenu(start.menu)) : 'none (Admin → Menu)'}`);
    if (isExampleMenu(start.menu)) console.log(`    ${exampleMenuNote(slug)}`);
  }
}

async function sql() {
  const { pack, setup } = await loadPack(positional[0]);
  const { provisioningSql, SetupError, functionSettingsFile } = await tools();
  const ref = flag('--project-ref');
  if (ref !== undefined && !/^[a-z0-9]{15,30}$/.test(ref)) fail(`--project-ref "${ref}" does not look like a Supabase project ref (the letters before .supabase.co in the project's address).`);
  const projectUrl = flag('--project-url') ?? (ref ? `https://${ref}.supabase.co` : undefined);
  if (!projectUrl && !has('--offline')) {
    fail('Which project is this for? Give --project-ref <ref> (the letters before .supabase.co in its address), or --project-url <address>.\n'
      + 'The database calls two of its own functions (lock-screen alerts, WhatsApp messages) and must be told where they are.\n'
      + 'For a database that should call nobody (a local try-out), say --offline.');
  }
  let made;
  try {
    made = provisioningSql({ pack, setup, projectUrl: projectUrl ?? null, replaceMenu: flags('--replace-menu') });
  } catch (error) {
    if (error instanceof SetupError) fail(error.message);
    throw error;
  }
  if (has('--stdout')) { process.stdout.write(made.sql); return; }
  const out = path.resolve(flag('--out') ?? path.join(ROOT, 'supabase', 'provision', pack.id));
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'provision.sql'), made.sql);
  writeFileSync(path.join(out, 'functions.env'), functionSettingsFile(pack, setup));
  console.log(`${rel(path.join(out, 'provision.sql'))}  (${Math.ceil(made.sql.length / 1024)} KB)`);
  for (const venue of made.summary) {
    console.log(`  ${venue.name}: ${plural(venue.tables, 'table')} in ${plural(venue.sections, 'section')}, ${plural(venue.dishes, 'dish', 'dishes')} in ${plural(venue.categories, 'course')}`);
  }
  console.log(projectUrl ? `  the database's own calls go to ${projectUrl.replace(/\/+$/, '')}/functions/v1/` : '  offline: the database calls no function');
  console.log(`${rel(path.join(out, 'functions.env'))}  (what the functions are told; no secret in it)`);
  for (const slug of Object.keys(pack.venues)) {
    if (isExampleMenu(setup.venues?.[slug]?.menu)) console.error(exampleMenuNote(slug));
  }
}

async function readMenu(file) {
  if (!file || !existsSync(file)) fail(`No such file: ${file ?? '(none given)'}`);
  const { checkMenu, countMenu, readMenuCsv } = await tools();
  const body = readFileSync(file, 'utf8');
  let menu; let rowOf;
  if (/\.json$/i.test(file)) {
    try { menu = JSON.parse(body); } catch (error) { fail(`${file} is not valid JSON: ${error.message}`); }
  } else {
    const read = readMenuCsv(body);
    if (read.problems.length) fail(`${file} could not be read:\n${read.problems.map((p) => `  - ${p}`).join('\n')}`);
    menu = read.menu; rowOf = read.rowOf;
  }
  const problems = checkMenu(menu, rowOf);
  if (problems.length) fail(`${file}: ${plural(problems.length, 'thing')} to put right before this menu can be loaded:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  return { menu, count: countMenu(menu) };
}

async function menuCheck() {
  const { count } = await readMenu(positional[0]);
  console.log(`${positional[0]}: ready. ${menuLine(count)}`);
}

async function menuImport() {
  const out = flag('--out');
  if (!out) fail('Where should the menu go? Give --out restaurants/<pack>/menu/<venue>.json');
  const { menu, count } = await readMenu(positional[0]);
  // Empty cells are left out, so the file reads like one written by hand.
  const tidy = (value) => (Array.isArray(value) ? value.map(tidy)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0)).map(([k, v]) => [k, tidy(v)]))
      : value);
  const file = { source: `Imported from ${path.basename(positional[0])}.`, ...tidy(menu) };
  mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  writeFileSync(out, `${JSON.stringify(file, null, 2)}\n`);
  console.log(`${out}: ${menuLine(count)}`);
}

/** Asks a question on the terminal and reads the answer without showing it. */
function askHidden(question) {
  return new Promise((resolve, reject) => {
    const { stdin, stderr } = process;
    stderr.write(question);
    if (!stdin.isTTY) {
      let typed = '';
      stdin.setEncoding('utf8');
      stdin.on('data', (chunk) => {
        typed += chunk;
        if (typed.includes('\n')) { stdin.pause(); resolve(typed.split(/\r?\n/)[0]); }
      });
      stdin.on('end', () => resolve(typed.trim()));
      return;
    }
    let typed = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData);
          stderr.write('\n');
          resolve(typed);
          return;
        }
        if (ch === '\u0003') { stdin.setRawMode(false); stderr.write('\n'); reject(new Error('Stopped.')); return; }
        if (ch === '\u007f' || ch === '\b') typed = typed.slice(0, -1); else typed += ch;
      }
    };
    stdin.on('data', onData);
  });
}

const ownerSql = (email) => `-- Makes the account ${email} the owner: an admin of every restaurant in this database.
-- Create the account first (Supabase dashboard → Authentication → Users → Add user, "Auto Confirm User" on).
DO $owner$
DECLARE
  v_user uuid;
BEGIN
  SELECT id INTO v_user FROM auth.users WHERE lower(email) = lower('${email.replace(/'/g, "''")}');
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'No account with the address ${email.replace(/'/g, "''")} yet. Create it in the dashboard (Authentication → Users → Add user), then run this again.';
  END IF;
  INSERT INTO public.user_roles(user_id, role, venue_id)
  SELECT v_user, 'admin', NULL
   WHERE NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = v_user AND role = 'admin' AND venue_id IS NULL);
END
$owner$;
`;

async function owner() {
  const email = (flag('--email') ?? '').trim();
  if (!/^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(email)) fail('Whose account? Give --email <the owner\'s email address>.');
  const projectUrl = (flag('--project-url') ?? (flag('--project-ref') ? `https://${flag('--project-ref')}.supabase.co` : '')).replace(/\/+$/, '');
  if (!projectUrl) { process.stdout.write(ownerSql(email)); return; }

  // The key and the password live in this process's memory only: read from the environment or typed, never written, never printed.
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim() || (await askHidden('The project\'s service_role key (Project Settings → API keys; it is not shown or kept): ')).trim();
  if (!key) fail('No key given.');
  const password = process.env.OWNER_PASSWORD ?? await askHidden(`A password for ${email} (at least 10 characters; not shown or kept): `);
  if (password.length < 10) fail('The password needs at least 10 characters.');
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const call = async (method, route, body) => {
    const response = await fetch(`${projectUrl}${route}`, { method, headers: { ...headers, Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
    const answer = await response.text();
    let data = null;
    try { data = answer ? JSON.parse(answer) : null; } catch { data = answer; }
    return { ok: response.ok, status: response.status, data };
  };

  let userId;
  const created = await call('POST', '/auth/v1/admin/users', { email, password, email_confirm: true });
  if (created.ok) {
    userId = created.data.id;
    console.log(`Account created: ${email}`);
  } else if (created.status === 422 || /already/i.test(JSON.stringify(created.data))) {
    // The account is there already (this was run before): find it, leave its password alone.
    for (let page = 1; page <= 50 && !userId; page += 1) {
      const listed = await call('GET', `/auth/v1/admin/users?page=${page}&per_page=200`);
      if (!listed.ok) fail(`Could not list the accounts (${listed.status}): ${JSON.stringify(listed.data)}`);
      const users = listed.data.users ?? [];
      userId = users.find((u) => (u.email ?? '').toLowerCase() === email.toLowerCase())?.id;
      if (users.length < 200) break;
    }
    if (!userId) fail(`The project says ${email} exists but it is not among its accounts.`);
    console.log(`Account was there already: ${email} (its password was not changed)`);
  } else {
    fail(`The project refused to create the account (${created.status}): ${JSON.stringify(created.data)}`);
  }

  const roles = await call('GET', `/rest/v1/user_roles?select=id&user_id=eq.${userId}&role=eq.admin&venue_id=is.null`);
  if (!roles.ok) fail(`Could not read the roles (${roles.status}): ${JSON.stringify(roles.data)}. Is the schema applied (the migrations)?`);
  if (roles.data.length) { console.log('It is the owner already.'); return; }
  const granted = await call('POST', '/rest/v1/user_roles', { user_id: userId, role: 'admin', venue_id: null });
  if (!granted.ok) fail(`Could not make it the owner (${granted.status}): ${JSON.stringify(granted.data)}`);
  console.log('It is now the owner: an admin of every restaurant in this database. Sign in at <the site>/admin/login.');
}

const commands = { check, sql, 'menu-check': menuCheck, 'menu-import': menuImport, owner };
if (!commands[command]) {
  fail(`${readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].split('\n').slice(2).map((line) => line.replace(/^ \* ?/, '')).join('\n')}`);
}
await commands[command]();
