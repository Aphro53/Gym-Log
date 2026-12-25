import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';

/** Where the end-to-end build goes, and the path it is served under. */
export const BUILD_FOLDER = '.e2e/dist';
export const BASE_PATH = '/gym-log/';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};

export interface Site {
  url: string;
  /** Every path requested so far. */
  requests: string[];
  /** Publishes a "new version" by changing the service worker, as a real deploy would. */
  publishUpdate: () => void;
  /** Stops answering. For the phone, this is what losing the connection looks like. */
  close: () => Promise<void>;
}

/** Serves the production build like GitHub Pages: under a sub-path, and 404 for anything else. */
export async function serveSite(): Promise<Site> {
  const requests: string[] = [];
  let version = 1;

  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    requests.push(pathname);
    const file = normalize(pathname.slice(BASE_PATH.length) || 'index.html');
    try {
      if (!pathname.startsWith(BASE_PATH) || file.startsWith('..')) throw new Error('outside the site');
      let body = await readFile(join(BUILD_FOLDER, file));
      if (file === 'sw.js') body = Buffer.concat([body, Buffer.from(`\n// version ${version}`)]);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' });
      response.end(body);
    } catch {
      response.writeHead(404).end('Not found');
    }
  });

  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://localhost:${port}${BASE_PATH}`,
    requests,
    publishUpdate: () => {
      version += 1;
    },
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
