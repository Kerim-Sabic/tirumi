/**
 * A pack's static files, served over the shared ones.
 *
 * public/ holds what every restaurant's site has (the service worker's
 * helpers, the fonts). restaurants/<id>/public/ holds the pack's own: its
 * photographs, icons, manifests, download pages. Both are served at the site's
 * root, and where both have a file at one address the pack's wins
 * (restaurants/README.md). Some addresses are made by the build instead of
 * kept as files: the hosting rules (_redirects, _headers) and, for a pack that
 * ships none, its icons and manifests. Those are "generated" here.
 *
 *   dev server   publicDir stays public/; a middleware answers the pack's
 *                files and the generated ones first (packPublicMiddleware).
 *   build        publicDir is a merged folder (mergedPublicDir): public/, then
 *                the pack's files over it, then the generated ones. Vite copies
 *                it into the output, and the service worker's precache list
 *                (vite-plugin-pwa's includeAssets) is read from it.
 *   scripts      publicFile() in ./active.mjs answers an address the same way.
 */
import { copyFileSync, createReadStream, existsSync, linkSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BASE_DIR, ROOT, packDir, packPublicDir } from './active.mjs';

export const SHARED_PUBLIC = path.join(ROOT, 'public');

/** Every file under `dir`, as addresses relative to it ("icons/icon-192.png"). */
export function filesUnder(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  const walk = (at, prefix) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path.join(at, entry.name), rel);
      else out.push(rel);
    }
  };
  walk(dir, '');
  return out.sort();
}

/**
 * The font files a pack's site needs: Inter (every screen's text), Lora (the
 * heading face until a theme names another, src/index.css) and each face its
 * theme names (src/lib/heading-fonts.json). public/fonts/ holds every face a
 * theme may choose; a site ships, and its service worker keeps on each
 * guest's phone, only its own.
 */
export function packFonts(id) {
  const faces = JSON.parse(readFileSync(path.join(ROOT, 'src', 'lib', 'heading-fonts.json'), 'utf8'));
  const themes = [path.join(packDir(id), 'theme.css'), path.join(BASE_DIR, 'theme.css')]
    .filter((file) => existsSync(file)).map((file) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join(' ');
  const used = new Set(['fonts/inter.woff2', 'fonts/lora.woff2']);
  for (const face of faces) {
    if (themes.includes(`'${face.family}'`) || themes.includes(`"${face.family}"`)) for (const file of face.files) used.add(file.replace(/^\/+/, ''));
  }
  return used;
}

/**
 * Where each address of the merged site comes from: the shared file, the
 * pack's, or (a string or Buffer) what the build made. The pack wins over
 * public/; a generated file wins over both, as the build only makes what is
 * meant to replace a file (the hosting rules) or what the pack lacks.
 */
export function overlay(id, generated = new Map()) {
  const sources = new Map();
  const fonts = packFonts(id);
  for (const rel of filesUnder(SHARED_PUBLIC)) {
    if (/^fonts\/.*\.woff2$/.test(rel) && !fonts.has(rel)) continue; // another theme's face
    sources.set(rel, { file: path.join(SHARED_PUBLIC, rel) });
  }
  const own = packPublicDir(id);
  for (const rel of filesUnder(own)) sources.set(rel, { file: path.join(own, rel) });
  for (const [address, content] of generated) sources.set(address.replace(/^\/+/, ''), { content });
  return sources;
}

/**
 * Writes the merged public folder for a build: node_modules/.cache/tableflow/public-<id>.
 * Files are hard links where the disk allows (instant, no copy of the
 * photographs), copies where it does not. Made afresh each build, so a file
 * deleted from the pack is gone from the next build too.
 */
export function mergedPublicDir(id, generated = new Map()) {
  const dir = path.join(ROOT, 'node_modules', '.cache', 'tableflow', `public-${id}`);
  rmSync(dir, { recursive: true, force: true });
  for (const [rel, source] of overlay(id, generated)) {
    const target = path.join(dir, rel);
    mkdirSync(path.dirname(target), { recursive: true });
    if (source.content !== undefined) { writeFileSync(target, source.content); continue; }
    try { linkSync(source.file, target); } catch { copyFileSync(source.file, target); }
  }
  return dir;
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.gif': 'image/gif', '.woff2': 'font/woff2', '.apk': 'application/vnd.android.package-archive',
};
export const contentType = (rel) => TYPES[path.extname(rel).toLowerCase()] ?? 'application/octet-stream';

/**
 * For the dev server: answers an address with the pack's file, or with what
 * the build makes, before Vite looks in public/. `generated()` is asked on
 * each request, so it may be computed lazily.
 */
export function packPublicMiddleware(id, generated = () => new Map()) {
  const own = packPublicDir(id);
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, ''); } catch { return next(); }
    if (!rel || rel.includes('..')) return next();
    const file = path.join(own, rel);
    const send = (body, size) => {
      res.statusCode = 200;
      res.setHeader('Content-Type', contentType(rel));
      res.setHeader('Cache-Control', 'no-cache');
      if (size !== undefined) res.setHeader('Content-Length', size);
      if (req.method === 'HEAD') return res.end();
      if (typeof body === 'string' || Buffer.isBuffer(body)) return res.end(body);
      body.pipe(res);
    };
    if (existsSync(file) && statSync(file).isFile()) return send(createReadStream(file), statSync(file).size);
    const made = generated().get(`/${rel}`);
    if (made !== undefined) return send(made);
    return next();
  };
}
