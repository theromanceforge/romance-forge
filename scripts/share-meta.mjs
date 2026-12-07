/**
 * Build-time share previews (Open Graph + Twitter cards).
 *
 * Link crawlers don't run JS, so tags must be static HTML. This Vite plugin:
 *  - injects landing tags into dist/index.html
 *  - emits dist/<story-id>/index.html per CATALOG story: the same app shell
 *    (asset URLs are absolute under base) with that story's tags. main.js reads
 *    the story id from the path and preselects it.
 *
 * Titles / blurbs / covers come from CATALOG in src/main.js (read from source,
 * since main.js needs a DOM). tests/share-meta.test.js checks it matches the
 * runtime CATALOG.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SITE_ORIGIN = 'https://theromanceforge.github.io';
export const SITE_NAME = 'Romance Forge';
export const LANDING_TITLE = 'Romance Forge — Choose-Your-Path Spicy Romance, Warm or Hot';
export const LANDING_DESCRIPTION =
  'Interactive spicy romance you read by choosing. Pick a story, set it to Warm or Hot, and branch through every choice. Every path burns differently.';
export const TWITTER_SITE = '@TheRomanceForge';
export const LOGO = '/brand/logo-heart-anvil.png';
// Real JPEG copy of hero-branching-fire-tree.png (that file is JPEG bytes under a .png name).
export const LANDING_IMAGE = '/brand/hero-branching-fire-tree.jpg';
export const LANDING_IMAGE_ALT = 'Romance Forge — branching fire tree woodcut';

/**
 * Public CATALOG (share pages): preview-gated stories (`preview: true`) are
 * excluded, so no /<id>/ page or OG tags exist for them until they go public.
 */
export function loadCatalog(mainSrc) {
  return loadRawCatalog(mainSrc).filter((c) => !c.preview);
}

/** Stories that get a share page and a sitemap entry: public and playable. */
export const liveStories = (catalog) => catalog.filter((c) => c.available && !c.preview);

/** Parse `const CATALOG = [...]` out of src/main.js (assetUrl stubbed to identity). */
export function loadRawCatalog(mainSrc = readFileSync(join(root, 'src/main.js'), 'utf8')) {
  const start = mainSrc.indexOf('const CATALOG = [');
  const end = mainSrc.indexOf('\n];', start);
  if (start < 0 || end < 0) throw new Error('[share-meta] CATALOG not found in src/main.js');
  const literal = mainSrc.slice(start + 'const CATALOG = '.length, end + 2);
  // eslint-disable-next-line no-new-func
  return new Function('assetUrl', `return ${literal};`)((p) => p);
}

/** MIME type from magic bytes (not the extension). */
export function imageType(file) {
  const b = readFileSync(file);
  if (b.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  return null;
}

/** Width/height from a PNG or JPEG header. */
export function imageSize(file) {
  const b = readFileSync(file);
  if (b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length) {
      const marker = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      }
      i += 2 + len;
    }
  }
  return null;
}

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Absolute https URL under the site base, e.g. abs('/romance-forge/', 'brand/x.png'). */
export function abs(base, path = '') {
  const b = base.endsWith('/') ? base : `${base}/`;
  return `${SITE_ORIGIN}${b}${String(path).replace(/^\//, '')}`;
}

/** Landscape 1280x720 share art: the story's opening scene illustration. */
// Real-JPEG copy of the reader's scene1.png (JPEG bytes under a .png name; left as-is for page weight).
import { existsSync } from 'node:fs';
export const storyShareImage = (id) => {
  const own = `/art/${id}/scene1.jpg`;
  // Stories without scene art yet share the landing image (never a 404 og:image).
  return existsSync(join(root, 'public', own)) ? own : LANDING_IMAGE;
};

/** Alt text matching the reader's own scene-art alt ("Illustration: <scene title>"). */
export function storyShareAlt(story) {
  if (storyShareImage(story.id) === LANDING_IMAGE) return `${story.title} — ${SITE_NAME}`;
  try {
    const src = readFileSync(join(root, 'artifacts/stories', story.id, 'scenes/scene1.js'), 'utf8');
    const m = src.match(/^\s*title:\s*(["'])(.*?)\1,?\s*$/m);
    if (m) return `Illustration: ${m[2]}`;
  } catch {
    /* fall through */
  }
  return `${story.title} — scene art`;
}

/** Meta values for the landing (story = null) or one CATALOG entry. */
export function pageMeta(base, story = null) {
  if (!story) {
    return {
      title: LANDING_TITLE,
      description: LANDING_DESCRIPTION,
      url: abs(base),
      image: abs(base, LANDING_IMAGE),
      imagePath: LANDING_IMAGE,
      imageAlt: LANDING_IMAGE_ALT,
      type: 'website',
    };
  }
  return {
    title: `${story.title} — ${SITE_NAME}`,
    description: story.blurb,
    url: abs(base, `${story.id}/`),
    // Optional CATALOG `shareImage` overrides the scene1 / landing default.
    image: abs(base, story.shareImage || storyShareImage(story.id)),
    imagePath: story.shareImage || storyShareImage(story.id),
    imageAlt: story.shareImage ? story.coverAlt || `${story.title} — ${SITE_NAME}` : storyShareAlt(story),
    type: 'website',
  };
}

export function metaTags(m) {
  const file = join(root, 'public', m.imagePath);
  const size = imageSize(file);
  const type = imageType(file);
  const tags = [
    `<meta name="description" content="${esc(m.description)}" />`,
    `<link rel="canonical" href="${esc(m.url)}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:type" content="${m.type}" />`,
    `<meta property="og:title" content="${esc(m.title)}" />`,
    `<meta property="og:description" content="${esc(m.description)}" />`,
    `<meta property="og:url" content="${esc(m.url)}" />`,
    `<meta property="og:image" content="${esc(m.image)}" />`,
    `<meta property="og:image:alt" content="${esc(m.imageAlt)}" />`,
    ...(type ? [`<meta property="og:image:type" content="${type}" />`] : []),
    ...(size
      ? [
          `<meta property="og:image:width" content="${size.width}" />`,
          `<meta property="og:image:height" content="${size.height}" />`,
        ]
      : []),
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:site" content="${TWITTER_SITE}" />`,
    `<meta name="twitter:title" content="${esc(m.title)}" />`,
    `<meta name="twitter:description" content="${esc(m.description)}" />`,
    `<meta name="twitter:image" content="${esc(m.image)}" />`,
    `<meta name="twitter:image:alt" content="${esc(m.imageAlt)}" />`,
  ];
  return tags.map((t) => `    ${t}`).join('\n');
}

/** WebSite + Organization JSON-LD for the landing page. */
export function jsonLd(base) {
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', name: SITE_NAME, url: abs(base), description: LANDING_DESCRIPTION, inLanguage: 'en' },
      { '@type': 'Organization', name: SITE_NAME, url: abs(base), logo: abs(base, LOGO) },
    ],
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return `    <script type="application/ld+json">${json}</script>`;
}

/** sitemap.xml: the homepage plus one share URL per live story. */
export function sitemapXml(base, catalog) {
  const urls = [abs(base), ...liveStories(catalog).map((c) => abs(base, `${c.id}/`))];
  const body = urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

/** Put the page's <title> + share tags into a built index.html. */
export function injectMeta(html, m) {
  const out = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(m.title)}</title>\n${metaTags(m)}`);
  if (out === html) throw new Error('[share-meta] <title> not found in index.html');
  return out;
}

export default function shareMeta() {
  let base = '/';
  return {
    name: 'romance-forge-share-meta',
    apply: 'build',
    enforce: 'post',
    configResolved(cfg) {
      base = cfg.base;
    },
    generateBundle(_opts, bundle) {
      const index = bundle['index.html'];
      if (!index || index.type !== 'asset') return;
      const shell = String(index.source);
      const catalog = loadCatalog();
      index.source = injectMeta(shell, pageMeta(base)).replace('  </head>', `${jsonLd(base)}\n  </head>`);
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemapXml(base, catalog) });
      for (const story of liveStories(catalog)) {
        this.emitFile({
          type: 'asset',
          fileName: `${story.id}/index.html`,
          source: injectMeta(shell, pageMeta(base, story)),
        });
      }
    },
  };
}
