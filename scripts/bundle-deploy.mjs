import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'dist-bundles');
fs.mkdirSync(OUT_DIR, { recursive: true });

function assertExists(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing required production artifact: ${relPath}`);
  }
  return full;
}

// 1. Validate core frontend + API + PWA artifacts
const requiredArtifacts = [
  'dist/index.html',
  'dist/sw.js',
  'dist/manifest.webmanifest',
  'dist/version.json',
  'dist/_headers',
  'dist/_redirects',
  'api/index.mjs',
  'api/_server.mjs',
  'netlify.toml',
  'vercel.json',
  'wordpress/krr-global-school-portal/krr-global-school-portal.php',
  'wordpress/krr-global-school-portal/readme.txt',
];
for (const rel of requiredArtifacts) {
  assertExists(rel);
}

// 2. Verify Permissions-Policy enables camera, microphone, and display-capture everywhere
for (const cfg of ['netlify.toml', 'vercel.json', 'public/_headers', 'dist/_headers']) {
  const content = fs.readFileSync(path.join(ROOT, cfg), 'utf8');
  if (!content.includes('camera=(self), microphone=(self), display-capture=(self)')) {
    throw new Error(`${cfg} is missing updated Permissions-Policy for camera, microphone, and display-capture.`);
  }
}

// 3. Copy WordPress plugin folder into dist-bundles & zip if available
const wpSrc = path.join(ROOT, 'wordpress', 'krr-global-school-portal');
const wpDest = path.join(OUT_DIR, 'krr-global-school-portal');
fs.rmSync(wpDest, { recursive: true, force: true });
fs.cpSync(wpSrc, wpDest, { recursive: true });

let wpZipCreated = false;
const wpZipPath = path.join(OUT_DIR, 'krr-global-wordpress-plugin.zip');
fs.rmSync(wpZipPath, { force: true });
try {
  execFileSync('zip', ['-r', wpZipPath, 'krr-global-school-portal'], {
    cwd: path.join(ROOT, 'wordpress'),
    stdio: 'ignore',
  });
  wpZipCreated = fs.existsSync(wpZipPath);
} catch {
  try {
    execFileSync(
      'python3',
      [
        '-c',
        `import os, zipfile, sys
src_dir, out_zip = sys.argv[1], sys.argv[2]
root_parent = os.path.dirname(src_dir)
with zipfile.ZipFile(out_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
    for r, _, files in os.walk(src_dir):
        for f in files:
            full = os.path.join(r, f)
            zf.write(full, os.path.relpath(full, root_parent))`,
        wpSrc,
        wpZipPath,
      ],
      { stdio: 'ignore' }
    );
    wpZipCreated = fs.existsSync(wpZipPath);
  } catch {
    wpZipCreated = false;
  }
}

// 4. Write deployment manifest summary
const buildVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'version.json'), 'utf8'));
const deployGuide = `# KRR Global Production Deployment Bundles

Built At: ${buildVersion.builtAt}
Build ID: ${buildVersion.buildId}

## 1. Vercel (Frontend + Serverless API)
- Config file: \`vercel.json\`
- Frontend output: \`dist/\`
- API bundle: \`api/index.mjs\` + \`api/_server.mjs\`
- Build command: \`rm -rf dist && npm run build\`
- Required Env Vars: \`DATABASE_URL\`, \`MASTER_SECRET_KEY\`, \`SUPABASE_URL\`, \`SUPABASE_SERVICE_ROLE_KEY\`
- Optional Virtual Classroom Env Vars: \`LIVEKIT_URL\`, \`LIVEKIT_API_KEY\`, \`LIVEKIT_API_SECRET\`, \`TURN_URL\`, \`TURN_USERNAME\`, \`TURN_CREDENTIAL\`

## 2. Netlify (Frontend SPA + PWA + API Proxy)
- Config file: \`netlify.toml\` + \`dist/_headers\` + \`dist/_redirects\`
- Publish directory: \`dist/\`
- Note: Point \`/api/*\` redirect in \`netlify.toml\` and \`public/_redirects\` to your live Node.js / Vercel backend domain if not using the default \`https://krrglobal.online\`.
- Real-time WebSockets (\`/api/vc-ws\`) require a persistent Node.js server (e.g. Render, Railway, Fly.io, VPS) running \`npm start\`, since serverless functions cannot hold long-lived WebSocket connections.

## 3. WordPress Integration Plugin
- Plugin folder: \`dist-bundles/krr-global-school-portal/\`
- Zip archive: ${wpZipCreated ? '\`dist-bundles/krr-global-wordpress-plugin.zip\`' : 'Run \`cd wordpress && zip -r ../dist-bundles/krr-global-wordpress-plugin.zip krr-global-school-portal\`'}
- Upload in WordPress Admin → Plugins → Add New → Upload Plugin, activate, then open **Settings → KRR Global Portal**.
- Shortcodes: \`[krr_school_portal view="login"]\`, \`[krr_virtual_classroom]\`, \`[krr_verify_report_card]\`, \`[krr_portal_button]\`.

## Teacher Local Device Recording
- Teachers can click **Record to My Device** inside the Virtual Classroom or **Record & Share** on any class card to capture **Screen + Mic**, **Camera + Mic**, or **Audio Only** directly to their device (\`.webm\`/\`.mp4\`/\`.m4a\`).
- Recordings <= 12 MB can also be uploaded to Supabase Storage and sent as portal notifications directly to absent students (with a one-click Copy WhatsApp Note button for easy WhatsApp sharing).
`;

fs.writeFileSync(path.join(OUT_DIR, 'DEPLOY_GUIDE.md'), deployGuide, 'utf8');
fs.writeFileSync(
  path.join(OUT_DIR, 'bundle-manifest.json'),
  JSON.stringify(
    {
      buildId: buildVersion.buildId,
      builtAt: buildVersion.builtAt,
      targets: {
        vercel: { ready: true, config: 'vercel.json', apiBundle: 'api/_server.mjs' },
        netlify: { ready: true, config: 'netlify.toml', publishDir: 'dist' },
        wordpress: { ready: true, pluginDir: 'wordpress/krr-global-school-portal', zipCreated: wpZipCreated },
      },
      permissionsPolicyVerified: true,
      pwaReady: true,
    },
    null,
    2
  ),
  'utf8'
);

console.log(
  `PRODUCTION_BUNDLES_READY (buildId=${buildVersion.buildId}, wpZip=${wpZipCreated})`
);
