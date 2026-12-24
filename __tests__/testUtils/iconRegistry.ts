import * as fs from 'node:fs';
import * as path from 'node:path';

const SRC = fs.readFileSync(path.join(process.cwd(), 'src/components/Icon.tsx'), 'utf8');

/** Every icon name the game can draw, read from the registry itself. */
export const REGISTERED_ICONS: ReadonlySet<string> = new Set(
  [...SRC.slice(SRC.indexOf('const ICON_REGISTRY')).matchAll(/^\s*'([^']+)':/gm)].map(m => m[1]),
);
