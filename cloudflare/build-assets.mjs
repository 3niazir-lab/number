import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const appApiDir = path.join(rootDir, 'app', 'api');
const backupApiDir = path.join(rootDir, '.cf_api_backup');
const nextCfDir = path.join(rootDir, '.next-cf');
const outDir = path.join(rootDir, 'out');
const targetPublicDir = path.join(__dirname, 'public');

function cleanupTemp() {
  if (fs.existsSync(nextCfDir)) {
    fs.rmSync(nextCfDir, { recursive: true, force: true });
  }
  if (fs.existsSync(outDir)) {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}

function restoreApiDir() {
  if (fs.existsSync(backupApiDir) && !fs.existsSync(appApiDir)) {
    fs.renameSync(backupApiDir, appApiDir);
  }
}

process.on('SIGINT', () => {
  restoreApiDir();
  cleanupTemp();
  process.exit(130);
});
process.on('SIGTERM', () => {
  restoreApiDir();
  cleanupTemp();
  process.exit(143);
});

// Recover if a previous run left backup behind
restoreApiDir();
cleanupTemp();

const hadApiDir = fs.existsSync(appApiDir);
try {
  if (hadApiDir) {
    fs.renameSync(appApiDir, backupApiDir);
  }

  execSync('npx next build', {
    cwd: rootDir,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: {
      ...process.env,
      NODE_ENV: 'production',
      CF_STATIC_EXPORT: '1',
      NEXT_TELEMETRY_DISABLED: '1',
    },
  });

  const exportSourceDir = fs.existsSync(path.join(nextCfDir, 'index.html'))
    ? nextCfDir
    : outDir;

  if (!fs.existsSync(path.join(exportSourceDir, 'index.html'))) {
    throw new Error('Static export failed: index.html was not produced.');
  }

  if (fs.existsSync(targetPublicDir)) {
    fs.rmSync(targetPublicDir, { recursive: true, force: true });
  }
  fs.cpSync(exportSourceDir, targetPublicDir, { recursive: true });
  console.log('Cloudflare static frontend assets built into cloudflare/public');
} finally {
  if (hadApiDir) {
    restoreApiDir();
  }
  cleanupTemp();
}
