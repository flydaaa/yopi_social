import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SITE_ORIGIN = 'https://yopi.social';

const readText = (relPath) => readFileSync(resolve(rootDir, relPath), 'utf8');

function readStringProp(objectBody, propName) {
  const regex = new RegExp(
    `\\b${propName}\\s*:\\s*(?:'((?:\\\\.|[^'\\\\])*)'|"((?:\\\\.|[^"\\\\])*)")`,
    's'
  );
  const match = objectBody.match(regex);
  if (!match) return null;
  const raw = match[1] ?? match[2];
  return raw.replace(/\\(['"\\])/g, '$1');
}

function extractRoutes(routesSource) {
  const blockMatch = routesSource.match(/export const SITE_ROUTES[\s\S]*?=\s*\[([\s\S]*?)\];/);
  if (!blockMatch) {
    throw new Error('Could not find SITE_ROUTES array in src/config/routes.ts');
  }
  const routes = [];
  const objectRegex = /\{([\s\S]*?)\}/g;
  for (const match of blockMatch[1].matchAll(objectRegex)) {
    const body = match[1];
    const routePath = readStringProp(body, 'path');
    const title = readStringProp(body, 'title');
    const description = readStringProp(body, 'description');
    if (routePath === null || title === null || description === null) {
      throw new Error(`Incomplete route entry in SITE_ROUTES: ${match[0]}`);
    }
    routes.push({ path: routePath, title, description });
  }
  if (routes.length === 0) {
    throw new Error('No routes found in SITE_ROUTES in src/config/routes.ts');
  }
  return routes;
}

function extractViteInputs(viteSource) {
  const inputBlockMatch = viteSource.match(/\binput\s*:\s*\{([\s\S]*?)\}/);
  if (!inputBlockMatch) {
    throw new Error('Could not find build.rollupOptions.input in vite.config.ts');
  }
  const files = new Set();
  const pageRegex = /page\(\s*['"](\.\/[^'"]+)['"]\s*\)/g;
  for (const match of inputBlockMatch[1].matchAll(pageRegex)) {
    files.add(match[1].replace(/^\.\//, ''));
  }
  return files;
}

function extractSitemapUrls(sitemapSource) {
  const urls = new Set();
  const locRegex = /<loc>\s*([^<\s]+)\s*<\/loc>/g;
  for (const match of sitemapSource.matchAll(locRegex)) {
    urls.add(match[1]);
  }
  return urls;
}

function getTagAttr(tag, attrName) {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = tag.match(regex);
  return match ? (match[1] ?? match[2]) : null;
}

function parseHeadMeta(html) {
  const headMatch = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  const head = headMatch ? headMatch[1] : html;

  const titleMatch = head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : null;

  let canonical = null;
  for (const match of head.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    const rel = getTagAttr(tag, 'rel');
    if (rel && rel.toLowerCase().split(/\s+/).includes('canonical')) {
      canonical = getTagAttr(tag, 'href');
      break;
    }
  }

  const meta = new Map();
  for (const match of head.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const key = getTagAttr(tag, 'property') ?? getTagAttr(tag, 'name');
    const content = getTagAttr(tag, 'content');
    if (key && content !== null) {
      meta.set(key.toLowerCase(), content.trim());
    }
  }

  return { title, canonical, meta };
}

const errors = [];
const routes = extractRoutes(readText('src/config/routes.ts'));
const viteInputs = extractViteInputs(readText('vite.config.ts'));
const sitemapUrls = extractSitemapUrls(readText('public/sitemap.xml'));

const expectedHtmlPaths = new Set();
const expectedSitemapUrls = new Set();

const requiredMetaKeys = [
  'description',
  'og:title',
  'og:description',
  'og:url',
  'og:image',
  'twitter:title',
  'twitter:description',
  'twitter:image',
];

for (const route of routes) {
  const { path: routePath, title: expectedTitle, description: expectedDescription } = route;
  const expectedUrl = `${SITE_ORIGIN}${routePath === '/' ? '/' : `${routePath}/`}`;
  const htmlRelPath = routePath === '/' ? 'index.html' : `${routePath.replace(/^\/+/, '')}/index.html`;
  const htmlAbsPath = resolve(rootDir, htmlRelPath);

  expectedHtmlPaths.add(htmlRelPath);
  expectedSitemapUrls.add(expectedUrl);

  if (!viteInputs.has(htmlRelPath)) {
    errors.push(`[vite.config.ts] Missing input entry for route "${routePath}" (${htmlRelPath})`);
  }

  if (!sitemapUrls.has(expectedUrl)) {
    errors.push(`[public/sitemap.xml] Missing <loc>${expectedUrl}</loc> for route "${routePath}"`);
  }

  if (!existsSync(htmlAbsPath)) {
    errors.push(`[${htmlRelPath}] Missing HTML file for route "${routePath}"`);
    continue;
  }

  const { title, canonical, meta } = parseHeadMeta(readFileSync(htmlAbsPath, 'utf8'));

  if (!title) {
    errors.push(`[${htmlRelPath}] Missing <title> tag`);
  } else if (title !== expectedTitle) {
    errors.push(`[${htmlRelPath}] <title> "${title}" does not match SITE_ROUTES title "${expectedTitle}"`);
  }

  if (!canonical) {
    errors.push(`[${htmlRelPath}] Missing <link rel="canonical" ...>`);
  } else if (canonical !== expectedUrl) {
    errors.push(`[${htmlRelPath}] Canonical "${canonical}" does not match expected "${expectedUrl}"`);
  }

  for (const key of requiredMetaKeys) {
    const value = meta.get(key);
    if (!value) {
      errors.push(`[${htmlRelPath}] Missing required meta tag "${key}"`);
    }
  }

  const description = meta.get('description');
  if (description && description !== expectedDescription) {
    errors.push(
      `[${htmlRelPath}] meta[name="description"] "${description}" does not match SITE_ROUTES description "${expectedDescription}"`
    );
  }

  const ogTitle = meta.get('og:title');
  if (ogTitle && ogTitle !== expectedTitle) {
    errors.push(`[${htmlRelPath}] og:title "${ogTitle}" does not match SITE_ROUTES title "${expectedTitle}"`);
  }

  const twitterTitle = meta.get('twitter:title');
  if (twitterTitle && twitterTitle !== expectedTitle) {
    errors.push(
      `[${htmlRelPath}] twitter:title "${twitterTitle}" does not match SITE_ROUTES title "${expectedTitle}"`
    );
  }

  const ogDescription = meta.get('og:description');
  const twitterDescription = meta.get('twitter:description');
  if (ogDescription && twitterDescription && ogDescription !== twitterDescription) {
    errors.push(
      `[${htmlRelPath}] og:description "${ogDescription}" does not match twitter:description "${twitterDescription}"`
    );
  }

  if (routePath !== '/') {
    if (ogDescription && ogDescription !== expectedDescription) {
      errors.push(
        `[${htmlRelPath}] og:description "${ogDescription}" does not match SITE_ROUTES description "${expectedDescription}"`
      );
    }
    if (twitterDescription && twitterDescription !== expectedDescription) {
      errors.push(
        `[${htmlRelPath}] twitter:description "${twitterDescription}" does not match SITE_ROUTES description "${expectedDescription}"`
      );
    }
  }

  const ogUrl = meta.get('og:url');
  if (ogUrl && ogUrl !== expectedUrl) {
    errors.push(`[${htmlRelPath}] og:url "${ogUrl}" does not match expected "${expectedUrl}"`);
  }
}

for (const inputFile of viteInputs) {
  if (!expectedHtmlPaths.has(inputFile)) {
    errors.push(`[vite.config.ts] Extra input entry "${inputFile}" not present in SITE_ROUTES`);
  }
}

for (const sitemapUrl of sitemapUrls) {
  if (!expectedSitemapUrls.has(sitemapUrl)) {
    errors.push(`[public/sitemap.xml] Extra <loc>${sitemapUrl}</loc> not present in SITE_ROUTES`);
  }
}

if (errors.length > 0) {
  console.error(`Route check failed with ${errors.length} issue(s):`);
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

console.log(`checked ${routes.length} routes: vite.config.ts, sitemap.xml, and html metadata are in sync.`);
