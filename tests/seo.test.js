import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import shareMeta, { loadCatalog, loadRawCatalog, liveStories, sitemapXml, imageSize } from '../scripts/share-meta.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = '/romance-forge/';
const SITE = 'https://theromanceforge.github.io/romance-forge/';

function generate() {
  const plugin = shareMeta();
  plugin.configResolved({ base: BASE });
  const bundle = { 'index.html': { type: 'asset', source: readFileSync(join(root, 'index.html'), 'utf8') } };
  const emitted = {};
  plugin.generateBundle.call({ emitFile: (f) => { emitted[f.fileName] = String(f.source); } }, {}, bundle);
  return { 'index.html': String(bundle['index.html'].source), ...emitted };
}

const LIVE_IDS = loadCatalog().filter((c) => c.available).map((c) => c.id);
const tag = (html, re) => html.match(re)?.[1];
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

describe('SEO: every live story has a full share page', () => {
  const pages = generate();

  it('there are live stories and none is preview-gated', () => {
    expect(LIVE_IDS.length).toBeGreaterThanOrEqual(8);
    expect(loadRawCatalog().filter((c) => c.preview)).toEqual([]);
  });

  it.each(LIVE_IDS)('%s: canonical, og:image (absolute, sized), twitter card, title, description', (id) => {
    const html = pages[`${id}/index.html`];
    expect(html, 'page emitted').toBeTruthy();
    expect(tag(html, /<link rel="canonical" href="([^"]+)"/)).toBe(`${SITE}${id}/`);
    const og = tag(html, /<meta property="og:image" content="([^"]+)"/);
    expect(og).toMatch(new RegExp(`^${SITE}(art|brand)/`));
    expect(tag(html, /<meta name="twitter:image" content="([^"]+)"/)).toBe(og);
    expect(tag(html, /<meta name="twitter:card" content="([^"]+)"/)).toBe('summary_large_image');
    const file = join(root, 'public', og.slice(SITE.length));
    expect(existsSync(file), og).toBe(true);
    const size = imageSize(file);
    expect(tag(html, /og:image:width" content="([^"]+)"/)).toBe(String(size.width));
    expect(tag(html, /og:image:height" content="([^"]+)"/)).toBe(String(size.height));
    expect(tag(html, /<title>([^<]+)<\/title>/)).toMatch(/\S — Romance Forge$/);
    expect(tag(html, /<meta name="description" content="([^"]+)"/).length).toBeGreaterThan(40);
    expect(tag(html, /og:site_name" content="([^"]+)"/)).toBe('Romance Forge');
    expect(tag(html, /<meta property="og:url" content="([^"]+)"/)).toBe(`${SITE}${id}/`);
  });

  it('no page exists for a story that is not live', () => {
    const shared = Object.keys(pages).filter((f) => f.endsWith('/index.html')).map((f) => f.split('/')[0]);
    expect(shared.sort()).toEqual([...LIVE_IDS].sort());
  });
});

describe('SEO: landing head', () => {
  const html = generate()['index.html'];

  it('has a descriptive title, description, canonical, OG image and Twitter card', () => {
    expect(tag(html, /<title>([^<]+)<\/title>/)).toMatch(/Spicy Romance/);
    expect(tag(html, /<title>([^<]+)<\/title>/).length).toBeLessThanOrEqual(65);
    expect(tag(html, /<meta name="description" content="([^"]+)"/).length).toBeLessThanOrEqual(160);
    expect(tag(html, /<link rel="canonical" href="([^"]+)"/)).toBe(SITE);
    expect(tag(html, /<meta property="og:image" content="([^"]+)"/)).toBe(`${SITE}brand/hero-branching-fire-tree.jpg`);
    expect(tag(html, /<meta name="twitter:card" content="([^"]+)"/)).toBe('summary_large_image');
  });

  it('JSON-LD parses and describes the WebSite and Organization', () => {
    const json = JSON.parse(tag(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/));
    const types = json['@graph'].map((n) => n['@type']);
    expect(types).toEqual(['WebSite', 'Organization']);
    expect(json['@graph'][1].logo).toBe(`${SITE}brand/logo-heart-anvil.png`);
  });

  it('keeps AdSense tags untouched', () => {
    expect(html).toContain('client=ca-pub-5396303048111032');
    expect(html).toContain('<meta name="google-adsense-account" content="ca-pub-5396303048111032" />');
    expect(readFileSync(join(root, 'public/ads.txt'), 'utf8')).toMatch(/pub-5396303048111032/);
  });
});

describe('SEO: sitemap and robots', () => {
  it('sitemap lists exactly the homepage and the live stories', () => {
    const xml = generate()['sitemap.xml'];
    expect(locs(xml)).toEqual([SITE, ...LIVE_IDS.map((id) => `${SITE}${id}/`)]);
  });

  it('preview-only and unavailable stories are not in the sitemap or share pages', () => {
    const catalog = [
      { id: 'live-one', available: true },
      { id: 'preview-one', available: true, preview: true },
      { id: 'not-yet', available: false },
    ];
    expect(liveStories(catalog).map((c) => c.id)).toEqual(['live-one']);
    expect(locs(sitemapXml(BASE, catalog))).toEqual([SITE, `${SITE}live-one/`]);
  });

  it('the Coming-soon teaser is not in the sitemap', () => {
    expect(generate()['sitemap.xml']).not.toContain('worth-the-wait');
  });

  it('robots.txt allows all and points at the sitemap', () => {
    const robots = readFileSync(join(root, 'public/robots.txt'), 'utf8');
    expect(robots).toMatch(/^User-agent: \*$/m);
    expect(robots).toMatch(/^Allow: \/$/m);
    expect(robots).not.toMatch(/^Disallow: ./m);
    expect(robots).toContain(`Sitemap: ${SITE}sitemap.xml`);
  });
});
