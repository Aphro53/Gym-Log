/*
 * Draws the PNG icons in public/ from public/favicon.svg. Only needed after
 * changing the drawing: npm run icons
 */
import { readFile, writeFile } from 'node:fs/promises';
import { webkit } from '@playwright/test';

const folder = new URL('../public/', import.meta.url);
const drawing = await readFile(new URL('favicon.svg', folder), 'utf8');
// iOS and Android round the corners themselves, so these icons fill the square.
const square = drawing.replace(/ rx="230"/, '');

const icons = [
  { file: 'apple-touch-icon.png', size: 180 },
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
  { file: 'icon-maskable-512.png', size: 512 },
];

const browser = await webkit.launch();
try {
  for (const { file, size } of icons) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${square}`);
    await writeFile(new URL(file, folder), await page.screenshot());
    await page.close();
    console.log(`${file} ${size}×${size}`);
  }
} finally {
  await browser.close();
}
