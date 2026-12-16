# Build context is repository root (`image_build_context: "../.."` in wrangler.jsonc)
# Supports BOTH:
#  1. Fast 60.000 FPS Highlight Clips (`POST /render` via Playwright Chromium + ffmpeg)
#  2. Async 1080×1920 Director's Cut Videos (`POST /director/jobs` via Remotion + Gemini)
FROM mcr.microsoft.com/playwright:v1.57.0-noble

WORKDIR /app

# Install ffmpeg for deterministic 60.000 FPS H.264 + AAC MP4 encoding & Remotion muxing
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

# Install lightweight runtime deps for Playwright clip rendering + TypeScript CLI execution
RUN npm init -y >/dev/null 2>&1 \
  && npm install --omit=dev playwright@1.57.0 tsx

# Install isolated Remotion renderer + bundler dependencies
COPY remotion/package.json remotion/package-lock.json ./remotion/
RUN npm --prefix remotion ci

# Copy shared TypeScript game engine, Director modules, assets, CLI, and Remotion studio sources
COPY package.json ./package.json
COPY tsconfig.json ./tsconfig.json
COPY src ./src
COPY assets ./assets
COPY scripts/lib/loadEnv.ts ./scripts/lib/loadEnv.ts
COPY scripts/lib/fetchGameById.ts ./scripts/lib/fetchGameById.ts
COPY scripts/lib/posthogFetch.ts ./scripts/lib/posthogFetch.ts
COPY scripts/director-cut.ts ./scripts/director-cut.ts
COPY remotion/tsconfig.json remotion/remotion.config.ts ./remotion/
COPY remotion/src ./remotion/src

# Pre-bundle Remotion 1080×1920 DirectorCut composition once at image build time
RUN npm --prefix remotion run bundle

# Copy dual-target HTTP container server & job runners
COPY workers/clip-renderer/container/renderClip.mjs ./workers/clip-renderer/container/renderClip.mjs
COPY workers/clip-renderer/container/directorJobs.mjs ./workers/clip-renderer/container/directorJobs.mjs
COPY workers/clip-renderer/container/server.mjs ./workers/clip-renderer/container/server.mjs

ENV PORT=8788
ENV HOST=0.0.0.0
ENV CLIP_RENDER_MODE=cloudflare
ENV CLIP_APP_BASE_URL=https://trioevo.com
ENV DIRECTOR_REPO_ROOT=/app

EXPOSE 8788

CMD ["node", "workers/clip-renderer/container/server.mjs"]
