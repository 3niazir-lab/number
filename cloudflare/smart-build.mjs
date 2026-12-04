import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const isCloudflareCi =
  process.env.WORKERS_CI === '1' ||
  process.env.CF_PAGES === '1' ||
  process.env.CF_STATIC_EXPORT === '1';

if (isCloudflareCi) {
  console.log('Cloudflare CI detected — building static assets into cloudflare/public...');
  execSync(`"${process.execPath}" "${path.join(__dirname, 'build-assets.mjs')}"`, {
    cwd: rootDir,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: process.env,
  });
} else {
  execSync('npx next build', {
    cwd: rootDir,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: '1',
    },
  });
}
