import { execFileSync } from 'node:child_process';
import { BASE_PATH, BUILD_FOLDER } from './server.ts';

/** Makes one production build for all tests, with a sub-path like the one on GitHub Pages. */
export default function build(): void {
  execFileSync('npx', ['vite', 'build', '--outDir', BUILD_FOLDER, '--logLevel', 'warn'], {
    env: { ...process.env, BASE_PATH },
    stdio: 'inherit',
  });
}
