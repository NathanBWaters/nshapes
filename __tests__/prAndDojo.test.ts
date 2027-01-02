import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(__dirname, '..');
const UNIFIED_PITCH =
  'Spot 3-card trios, trigger huge chain reactions, and climb Summit Peak in a fast pattern-matching roguelike.';

function readText(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function readJpegHeader(relPath: string): { width: number; height: number; bytes: number } {
  const buf = fs.readFileSync(path.join(ROOT, relPath));
  expect(buf.readUInt16BE(0)).toBe(0xffd8);
  let at = 2;
  // Step over the segments until the one that says how big the picture is (SOF0 to SOF2).
  while (buf[at + 1] < 0xc0 || buf[at + 1] > 0xc2) at += 2 + buf.readUInt16BE(at + 2);
  return { width: buf.readUInt16BE(at + 7), height: buf.readUInt16BE(at + 5), bytes: buf.length };
}

describe('PR, OpenGraph, DOJO Landing, Trailer & Playtest Suite ([TP-06..09, TP-20])', () => {
  describe('[TP-06] OG hero artwork, HTML metadata, and unified elevator pitch', () => {
    it('ships public/link-card.jpg as a 1200x630 JPEG light enough for every chat, photographed from the real art', () => {
      const info = readJpegHeader('public/link-card.jpg');
      expect(info.width).toBe(1200);
      expect(info.height).toBe(630);
      expect(info.bytes).toBeGreaterThan(60_000);
      expect(info.bytes).toBeLessThan(300_000);

      expect(readText('scripts/store/generate-link-card.mjs')).toContain('/dev/link-card');
      expect(readText('app/dev/link-card.tsx')).toContain('testID="link-card"');
    });

    it('throws a real Set in the link picture', () => {
      const cards = [...readText('app/dev/link-card.tsx').matchAll(/shape: '(\w+)', color: '(\w+)', number: (\d), shading: '(\w+)'/g)].map(m => m.slice(1));
      expect(cards).toHaveLength(3);
      for (let trait = 0; trait < 4; trait++) expect(new Set(cards.map(c => c[trait])).size).not.toBe(2);
    });

    it('points every page at the link picture', () => {
      for (const page of ['about', 'guide', 'games-like-balatro', 'pattern-matching-roguelike', 'colorblind-friendly-card-puzzle']) {
        const html = readText(`public/${page}/index.html`);
        expect(html).toContain('property="og:image" content="https://trioevo.com/link-card.jpg"');
        expect(html).not.toContain('og-hero');
      }
    });

    it('upgrades app/+html.tsx to summary_large_image, link-card.jpg (1200x630), #F3EAD8 theme-color, TrioEvo title, VideoGame JSON-LD, and unified pitch', () => {
      const html = readText('app/+html.tsx');
      expect(html).toContain('name="twitter:card" content="summary_large_image"');
      expect(html).toContain('property="og:image" content="https://trioevo.com/link-card.jpg"');
      expect(html).toContain('name="twitter:image" content="https://trioevo.com/link-card.jpg"');
      expect(html).toContain('property="og:image:width" content="1200"');
      expect(html).toContain('property="og:image:height" content="630"');
      expect(html).toContain('name="theme-color" content="#F3EAD8"');
      expect(html).toContain('TrioEvo — Pattern-Matching Roguelike');
      expect(html).toContain('"@type": "VideoGame"');
      expect(html).toContain(UNIFIED_PITCH);
    });

    it('configures TrioEvo branding & com.trioevo.app in app.config.js with unified pitch for web.description', () => {
      const prevBase = process.env.EXPO_BASE_URL;
      delete process.env.EXPO_BASE_URL;
      const cfg = require(path.join(ROOT, 'app.config.js'));
      if (prevBase !== undefined) process.env.EXPO_BASE_URL = prevBase;

      const expo = (cfg.default ?? cfg).expo;
      expect(expo.name).toBe('TrioEvo');
      expect(expo.web.name).toBe('TrioEvo');
      expect(expo.web.description).toBe(UNIFIED_PITCH);
      expect(expo.ios.bundleIdentifier).toBe('com.trioevo.app');
      expect(expo.android.package).toBe('com.trioevo.app');
    });
  });

  describe('[TP-08] Clean top-level Guide & Move-2 SEO/AEO pages (zero /dojo URLs)', () => {
    it('ships public/guide/index.html, styles.css, 3 SEO/AEO pages, sitemap.xml, robots.txt, and Wrangler Static Assets config with zero public/dojo directory', () => {
      expect(fs.existsSync(path.join(ROOT, 'public/dojo'))).toBe(false);

      const html = readText('public/guide/index.html');
      const css = readText('public/guide/styles.css');

      expect(html).toContain('/link-card.jpg');
      expect(html).toContain('/guide/styles.css');
      expect(html).toContain(UNIFIED_PITCH);
      expect(html).toContain('Play Free in Browser');
      expect(html).toContain('href="/"');
      expect(html).toContain('https://discord.gg/JFkUmp54Sp');

      // 3 visual one-liner cards + verified Circle/Triangle/Bolt × Orange/Blue/Pink palette
      expect(html).toContain('1. Spot a 3-Card Trio');
      expect(html).toContain('2. Fire Explosive Weapons');
      expect(html).toContain('3. Shop &amp; Evolve');
      expect(html).toContain('#DF5A00');
      expect(html).toContain('#007ED9');
      expect(html).toContain('#940E65');

      // Core 6 Critters showcased
      for (const critter of ['Orange Tabby', 'Sly Fox', 'Panda', 'Emperor Penguin', 'Corgi', 'Axolotl']) {
        expect(html).toContain(critter);
      }

      // Top-level SEO/AEO pages + sitemap/robots + Cloudflare Workers config
      for (const slug of [
        'pattern-matching-roguelike',
        'games-like-balatro',
        'colorblind-friendly-card-puzzle',
      ]) {
        const page = readText(`public/${slug}/index.html`);
        expect(page).toContain(`https://trioevo.com/${slug}`);
        expect(page).toContain('"@type": "FAQPage"');
        expect(page).not.toContain('/dojo');
      }
      // No public page may sell a mode that is gone. Support says once what happened to them.
      for (const file of ['public/about/index.html', 'public/guide/index.html', 'public/pattern-matching-roguelike/index.html', 'public/games-like-balatro/index.html', 'public/colorblind-friendly-card-puzzle/index.html', 'public/sitemap.xml', 'public/manifest.json', 'app/+html.tsx']) {
        expect([file, readText(file).match(/adventure|starfall|free play|daily|parry|207|61 (campaign|stages)|ascension/gi)]).toEqual([file, null]);
      }
      expect(readText('public/sitemap.xml')).toContain('https://trioevo.com/about');
      expect(readText('public/sitemap.xml')).toContain('https://trioevo.com/guide');
      expect(readText('public/robots.txt')).toContain('https://trioevo.com/sitemap.xml');
      expect(readText('wrangler.jsonc')).toContain('"trioevo.com"');
      expect(readText('wrangler.jsonc')).toContain('"/about"');

      // PlayAid LLC About page & consistent legal attribution across public pages
      const aboutHtml = readText('public/about/index.html');
      expect(aboutHtml).toContain('PlayAid LLC');
      expect(aboutHtml).toContain('San Francisco');
      expect(aboutHtml).toContain('150143418');
      expect(aboutHtml).toContain('nathan@playaid.app');
      expect(aboutHtml).toContain('nathan@trioevo.com');
      expect(aboutHtml).toContain('/about/01-spot-a-set.webp');
      expect(fs.existsSync(path.join(ROOT, 'public/about/01-spot-a-set.webp'))).toBe(true);
      for (const publicFile of [
        'public/about/index.html',
        'public/privacy.html',
        'public/support.html',
        'public/guide/index.html',
        'app/+html.tsx',
      ]) {
        const content = readText(publicFile);
        expect(content).toContain('PlayAid LLC');
        expect(content).not.toContain('Nathan Waters');
      }

      // Responsive Storybook styles + reduced-motion respect
      expect(css).toContain('#F4EFE6');
      expect(css).toContain('@media (max-width: 960px)');
      expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    });
  });

  describe('[TP-09] PR showcase shots & ffmpeg clip exporter', () => {
    it('has a capture shot for every scene of the trailer', () => {
      const out = execFileSync('node', [path.join(ROOT, 'scripts/motion/capture.mjs'), '--list'], {
        cwd: ROOT,
        encoding: 'utf8',
      });
      const scenes = [...readText('scripts/pr/build-trailer.mjs').matchAll(/\{ id: '([^']+)', label/g)].map(m => m[1]).filter(id => id !== 'og-hero');
      expect(scenes).toHaveLength(4);
      for (const shotId of scenes) expect(out).toMatch(new RegExp(`^  ${shotId} `, 'm'));
    });

    it('wires --clip and --slowmo-impact into scripts/motion/capture.mjs and exports deterministic slow-mo timings', () => {
      const captureSrc = readText('scripts/motion/capture.mjs');
      expect(captureSrc).toContain("from './exportClip.mjs'");
      expect(captureSrc).toContain("args['slowmo-impact']");
      expect(captureSrc).toContain('args.clip');

      // Verify exportClip.mjs pure timing & ffmpeg argument builders via Node ESM
      const probeScript = `
        import { findPeakActivityFrame, buildSlowMoFrameList, buildFfmpegArgs } from './scripts/motion/exportClip.mjs';
        const peak = findPeakActivityFrame({ preroll: 2, activity: [0, 1, 10, 500, 120, 20] });
        const frames = Array.from({ length: 20 }, (_, i) => ({ name: 'f' + String(i).padStart(3, '0') + '.png', index: i, file: '/tmp/f' + i + '.png' }));
        const timed = buildSlowMoFrameList(frames, { fps: 60, slowmoImpact: true, impactFrame: peak });
        const slowCount = timed.filter(f => f.slowmo).length;
        const mp4 = buildFfmpegArgs({ concatPath: '/tmp/c.txt', outputPath: '/tmp/out.mp4', format: 'mp4', vertical: true });
        const webm = buildFfmpegArgs({ concatPath: '/tmp/c.txt', outputPath: '/tmp/out.webm', format: 'webm', vertical: true });
        const gif = buildFfmpegArgs({ concatPath: '/tmp/c.txt', outputPath: '/tmp/out.gif', format: 'gif', vertical: true });
        console.log(JSON.stringify({ peak, slowCount, mp4, webm, gif }));
      `;
      const parsed = JSON.parse(
        execFileSync('node', ['--input-type=module', '-e', probeScript], {
          cwd: ROOT,
          encoding: 'utf8',
        })
      );
      expect(parsed.peak).toBe(1);
      expect(parsed.slowCount).toBe(12); // indices 0..11 inside [1-2, 1+10]
      expect(parsed.mp4.join(' ')).toContain('libx264');
      expect(parsed.mp4.join(' ')).toContain('720:1280');
      expect(parsed.webm.join(' ')).toContain('libvpx-vp9');
      expect(parsed.gif.join(' ')).toContain('palettegen');
    });
  });
});
