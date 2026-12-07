import type { CoopRoom } from './coopRoom';
import type { SocialHub } from './socialHub';

declare global {
  namespace Cloudflare {
    interface Env {
      COOP_ROOM: DurableObjectNamespace<CoopRoom>;
      SOCIAL_HUB: DurableObjectNamespace<SocialHub>;
      APP_BASE_URL?: string;
      FEEDBACK_ADMIN_KEY?: string;
      CLIP_RENDERER_URL?: string;
    }
  }
}

export {};
