import { formatRunShareText } from '@/social/share';
import {
  detectSupportedVideoMimeType,
  isOnDeviceVideoCaptureSupported,
} from '@/social/videoCapture';
import { chip } from '@/audio/chip';

describe('Social Sharing & On-Device Highlight Video Capture', () => {
  it('formats crisp Adventure and Summit share text with replay link and weapon build', () => {
    const advText = formatRunShareText({
      displayName: 'Alex',
      mode: 'adventure',
      replayId: 'K7M2P9X',
      fallbackUrl: 'https://nathanbwaters.github.io/nshapes/?mode=adventure&level=1-4',
      stats: {
        dpm: 940,
        clearMs: 31200,
        biggestHit: 128,
        totalDamage: 488,
        matches: 7,
        mistakes: 0,
        stars: 3,
        victory: true,
      },
      build: {
        fighter: 'Sly Fox',
        weapons: [{ id: 'blast-powder', level: 2 }],
        skillNodes: [],
        levelId: '1-4',
        levelName: 'Boom Practice',
        stars: 3,
      },
      serverBaseUrl: 'https://worker.example',
    });

    expect(advText).toContain('Alex');
    expect(advText).toContain('★★★');
    expect(advText).toContain('940 DPM');
    expect(advText).toContain('0:31.2');
    expect(advText).toContain('Best Hit 128');
    expect(advText).toContain('Blast Powder');
    expect(advText).toContain('https://worker.example/r/K7M2P9X');
  });

  it('cleanly detects unsupported video capture in headless Jest without throwing', () => {
    expect(detectSupportedVideoMimeType()).toBeNull();
    expect(isOnDeviceVideoCaptureSupported()).toBe(false);
    expect(chip.tapAudioStream()).toBeNull();
  });
});
