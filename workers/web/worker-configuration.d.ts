/* eslint-disable */
interface __BaseEnv_Env { ASSETS: Fetcher; FEEDBACK_ADMIN_KEY: string; POSTHOG_PERSONAL_API_KEY: string; }
interface Env extends __BaseEnv_Env {}
declare namespace Cloudflare {
  interface GlobalProps { mainModule: typeof import('./index'); }
  interface Env extends __BaseEnv_Env {}
}
type StringifyValues<T extends Record<string, unknown>> = { [K in keyof T]: T[K] extends string ? T[K] : string };
declare namespace NodeJS {
  interface ProcessEnv extends StringifyValues<Pick<Cloudflare.Env, 'FEEDBACK_ADMIN_KEY' | 'POSTHOG_PERSONAL_API_KEY'>> {}
}
declare module '*.txt' { const value: string; export default value; }
declare module '*.html' { const value: string; export default value; }
declare module '*.sql' { const value: string; export default value; }
declare module '*.bin' { const value: ArrayBuffer; export default value; }
declare module '*.wasm' { const value: WebAssembly.Module; export default value; }
declare module '*.wasm?module' { const value: WebAssembly.Module; export default value; }
