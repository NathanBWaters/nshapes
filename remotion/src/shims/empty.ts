/**
 * Safe empty browser shim for native-only React Native / Expo modules that might be
 * transitively referenced behind `try { require(...) } catch` blocks in shared `src/utils`.
 */
export const createMMKV = () => ({
  getString: () => undefined,
  set: () => undefined,
  getBoolean: () => undefined,
  delete: () => undefined,
  contains: () => false,
});

export default {};
