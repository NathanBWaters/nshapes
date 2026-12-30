import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { isAllowedCorsOrigin } from '../src/index';

const ALLOWED_CRAZYGAMES_ORIGINS = [
  'https://trioevo.game-files.crazygames.com',
  'https://12345.game-files.crazygames.com',
  'https://games.crazygames.com',
  'https://www.crazygames.com',
  'https://crazygames.com',
  'https://app.crazygames.com',
  'capacitor://app.crazygames.com',
  'https://games.crazygames.net',
  'https://crazygames.net',
  'https://www.1001juegos.com',
  'https://1001juegos.com',
];

const REJECTED_ORIGINS = [
  'https://evil-crazygames.com',
  'https://crazygames.com.evil.com',
  'https://1001juegos.com.attacker.test',
  'http://games.crazygames.com',
  'http://trioevo.game-files.crazygames.com',
  'capacitor://evil.crazygames.com',
  'https://trioevo.game-files.crazygames.com:8443',
  'https://untrusted.example.com',
];

describe('Co-Op Worker CORS — CrazyGames iframe & app allowlist', () => {
  it('matches all official CrazyGames & 1001juegos origins and rejects spoofed lookalikes', () => {
    for (const origin of ALLOWED_CRAZYGAMES_ORIGINS) {
      expect(isAllowedCorsOrigin(origin), `expected allowed: ${origin}`).toBe(true);
    }
    for (const origin of REJECTED_ORIGINS) {
      expect(isAllowedCorsOrigin(origin), `expected rejected: ${origin}`).toBe(false);
    }
  });

  it('reflects Access-Control-Allow-Origin on OPTIONS preflight and POST /room for CrazyGames origins', async () => {
    for (const origin of ALLOWED_CRAZYGAMES_ORIGINS) {
      const preflight = await SELF.fetch('https://coop.test/room', {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(origin);
      expect(preflight.headers.get('Vary')).toBe('Origin');

      const create = await SELF.fetch('https://coop.test/room', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'lab' }),
      });
      expect(create.status).toBe(201);
      expect(create.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    }
  });

  it('allows POST /social/profile from CrazyGames origins and omits ACAO for untrusted origins', async () => {
    const allowedRes = await SELF.fetch('https://coop.test/social/profile', {
      method: 'POST',
      headers: {
        Origin: 'https://trioevo.game-files.crazygames.com',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ displayName: 'CrazyTabby', fighter: 'Orange Tabby' }),
    });
    expect(allowedRes.status).toBe(201);
    expect(allowedRes.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://trioevo.game-files.crazygames.com',
    );

    const capRes = await SELF.fetch('https://coop.test/social/profile', {
      method: 'POST',
      headers: {
        Origin: 'capacitor://app.crazygames.com',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ displayName: 'CapTabby', fighter: 'Orange Tabby' }),
    });
    expect(capRes.status).toBe(201);
    expect(capRes.headers.get('Access-Control-Allow-Origin')).toBe('capacitor://app.crazygames.com');

    for (const evil of REJECTED_ORIGINS) {
      const res = await SELF.fetch('https://coop.test/room', {
        method: 'POST',
        headers: { Origin: evil, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'lab' }),
      });
      expect(res.headers.get('Access-Control-Allow-Origin'), `should omit ACAO for ${evil}`).toBeNull();
    }
  });
});
