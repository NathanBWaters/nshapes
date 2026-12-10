/**
 * Single async boundary for all Three.js 2D-Cel 3D toon renderers (`AxolotlToonController`
 * and `EnemyToonController`).
 *
 * Expo Metro's web chunk serializer hoists any module shared by >= 2 async chunks into
 * `/__common.js`, which `dist/index.html` loads synchronously on `/`. Keeping both 3D
 * controllers behind this single dynamic import boundary ensures `three` + `GLTFLoader`
 * (~950 KB raw / ~230 KB gzip) stay 100% out of cold-boot JS and are only downloaded
 * when the user explicitly opens a 3D preview.
 */
export { AxolotlToonController, DEFAULT_TOON_STYLE } from './axolotlToonRenderer';
export { EnemyToonController, DEFAULT_ENEMY_TOON_STYLE } from './enemyToonRenderer';
