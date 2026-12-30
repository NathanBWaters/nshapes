#!/usr/bin/env node
/**
 * Photographs `/dev/link-card` into `public/link-card.jpg` (1200×630): the picture a chat shows when somebody sends a link
 * to trioevo.com. The page is built from the game's own art, so run this again when the art changes.
 *
 * Needs the web dev server, because dev pages are not in a production build:
 *   npm run web               (in another terminal; LINK_CARD_BASE_URL if it is not on :8081)
 *   npm run store:link-card
 *
 * A JPEG, because some chats show no picture at all when it is heavy, and painted art is four times the size as a PNG.
 * Chats keep a picture for a long time by its address: give the file a new name when the new one has to be seen at once.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const OUT_PATH = 'public/link-card.jpg';
const BASE_URL = process.env.LINK_CARD_BASE_URL ?? 'http://localhost:8081';

const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  // Nothing leaves this computer but the request for the game's own font.
  await page.route('https://**/*', r => (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(r.request().url()) ? r.continue() : r.abort()));
  await page.goto(`${BASE_URL}/dev/link-card`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.getByTestId('link-card').waitFor({ timeout: 20_000 });
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(i => i.decode().catch(() => {})));
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(process.cwd(), OUT_PATH), type: 'jpeg', quality: 90 });
  console.log(`✓ ${OUT_PATH} (1200x630, ${Math.round(fs.statSync(OUT_PATH).size / 1024)} KB)`);
} finally {
  await browser.close();
}
