# NShapes 60 FPS Clip Renderer (Cloudflare Containers + Local Mac)

Server-side deterministic **60.000 FPS** H.264 + AAC MP4 renderer that mounts the real `AdventureRun` component at `1.0×` unscaled via `/clip-render`—supporting both default **9:16 TikTok / Instagram Reels** (`720×1280`) and **Match My Screen** user dimensions.

## Run Locally on Your Mac (`$0/mo`, Apple Silicon GPU)

```bash
# Terminal 1: Start NShapes web app (or omit CLIP_APP_BASE_URL to render production GitHub Pages)
npx expo start --web --port 8081

# Terminal 2: Start the 60 FPS clip renderer on your Mac (http://localhost:8788)
npm run clip-renderer:mac
```

Open NShapes with `?clipRenderer=http://localhost:8788` (or set `EXPO_PUBLIC_CLIP_RENDER_URL=http://localhost:8788`), finish a fight, and tap **Save Clip**.

### Optional: Expose Your Mac Renderer to Phones / Friends via Cloudflare Tunnel

```bash
brew install cloudflared
cloudflared tunnel --url http://localhost:8788
```

Set the generated `https://*.trycloudflare.com` URL as `MAC_TUNNEL_URL` (or `CLIP_RENDERER_URL` on `nshapes-coop-room`) to serve remote phones directly from your Mac for free.

## Deploy to Cloudflare Containers (`~$0.0014/clip`, scales to zero)

Requires Docker (automatically provided in `.github/workflows/deploy-clip-renderer.yml`):

```bash
cd workers/clip-renderer
npm install
npx wrangler deploy
```

Then set `CLIP_RENDERER_URL` on `workers/coop-room` (or run `.github/workflows/deploy-clip-renderer.yml` via GitHub Actions with `CLOUDFLARE_API_TOKEN` & `CLOUDFLARE_ACCOUNT_ID`).
