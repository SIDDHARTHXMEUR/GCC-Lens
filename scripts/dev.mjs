import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function launch(name, prefix) {
  const isWin = process.platform === 'win32';
  const cmd = isWin ? 'cmd.exe' : 'npm';
  const args = isWin
    ? ['/d', '/s', '/c', `npm --prefix ${prefix} run dev`]
    : ['--prefix', prefix, 'run', 'dev'];

  const child = spawn(cmd, args, {
    cwd: rootDir,
    stdio: 'inherit'
  });

  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });

  return child;
}

const api = launch('api', 'api');
const web = launch('web', 'web');

function shutdown() {
  api.kill('SIGINT');
  web.kill('SIGINT');
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
