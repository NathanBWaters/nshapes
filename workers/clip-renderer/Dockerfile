FROM mcr.microsoft.com/playwright:v1.57.0-noble

WORKDIR /app

# Install ffmpeg for deterministic 60.000 FPS H.264 + AAC MP4 encoding
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

# Install playwright runtime matching the base image browsers
RUN npm init -y >/dev/null 2>&1 \
  && npm install --omit=dev playwright@1.57.0

COPY container/renderClip.mjs ./container/renderClip.mjs
COPY container/server.mjs ./container/server.mjs

ENV PORT=8788
ENV HOST=0.0.0.0
ENV CLIP_RENDER_MODE=cloudflare
ENV CLIP_APP_BASE_URL=https://nathanbwaters.github.io/nshapes

EXPOSE 8788

CMD ["node", "container/server.mjs"]
