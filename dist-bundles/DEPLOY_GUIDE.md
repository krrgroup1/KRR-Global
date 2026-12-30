# KRR Global Production Deployment Bundles

Built At: 2026-12-30T12:27:04.674Z
Build ID: 20261230122704-8ae31e

## 1. Vercel (Frontend + Serverless API)
- Config file: `vercel.json`
- Frontend output: `dist/`
- API bundle: `api/index.mjs` + `api/_server.mjs`
- Build command: `rm -rf dist && npm run build`
- Required Env Vars: `DATABASE_URL`, `MASTER_SECRET_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
- Optional Virtual Classroom Env Vars: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`

## 2. Netlify (Frontend SPA + PWA + API Proxy)
- Config file: `netlify.toml` + `dist/_headers` + `dist/_redirects`
- Publish directory: `dist/`
- Note: Point `/api/*` redirect in `netlify.toml` and `public/_redirects` to your live Node.js / Vercel backend domain if not using the default `https://krrglobal.online`.
- Real-time WebSockets (`/api/vc-ws`) require a persistent Node.js server (e.g. Render, Railway, Fly.io, VPS) running `npm start`, since serverless functions cannot hold long-lived WebSocket connections.

## 3. WordPress Integration Plugin
- Plugin folder: `dist-bundles/krr-global-school-portal/`
- Zip archive: `dist-bundles/krr-global-wordpress-plugin.zip`
- Upload in WordPress Admin → Plugins → Add New → Upload Plugin, activate, then open **Settings → KRR Global Portal**.
- Shortcodes: `[krr_school_portal view="login"]`, `[krr_virtual_classroom]`, `[krr_verify_report_card]`, `[krr_portal_button]`.

## Teacher Local Device Recording
- Teachers can click **Record to My Device** inside the Virtual Classroom or **Record & Share** on any class card to capture **Screen + Mic**, **Camera + Mic**, or **Audio Only** directly to their device (`.webm`/`.mp4`/`.m4a`).
- Recordings <= 12 MB can also be uploaded to Supabase Storage and sent as portal notifications directly to absent students (with a one-click Copy WhatsApp Note button for easy WhatsApp sharing).
