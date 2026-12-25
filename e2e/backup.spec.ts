import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from './app.ts';

interface Shared {
  keys: string[];
  name: string;
  type: string;
  text: string;
}

/** Stands in for the iOS share sheet, which a test browser does not have. */
async function fakeShareSheet(page: Page, outcome: 'saved' | 'dismissed' | 'too slow, then saved'): Promise<void> {
  await page.addInitScript((result) => {
    const shared: Shared[] = [];
    let calls = 0;
    Object.assign(window, { shared });
    Object.assign(navigator, {
      canShare: () => true,
      share: async (data: ShareData) => {
        calls += 1;
        if (result === 'dismissed') throw new DOMException('Share canceled', 'AbortError');
        if (result === 'too slow, then saved' && calls === 1) throw new DOMException('Not now', 'NotAllowedError');
        const file = data.files![0]!;
        shared.push({ keys: Object.keys(data), name: file.name, type: file.type, text: await file.text() });
      },
    });
  }, outcome);
}

const sharedFiles = (page: Page): Promise<Shared[]> =>
  page.evaluate(() => (window as unknown as Window & { shared: Shared[] }).shared);

test('export through the share sheet, then restore on a fresh phone', async ({ app, page, browser, site }) => {
  await fakeShareSheet(page, 'saved');
  await app.setTime('2026-12-14T18:00:00-05:00');
  await app.launch();
  await app.quickSession('Push A', [['Pec deck', '50', '10']]);
  await app.openTab('Settings');
  await expect(page.getByText('No backup yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Export backup' }).tap();
  await expect(page.getByText('Last backup today, Mon 14 Dec at 18:00.')).toBeVisible();

  const [file] = await sharedFiles(page);
  // Only the file: a title or text would make iOS save a second, stray file.
  expect(file).toMatchObject({ keys: ['files'], name: 'gym-log-2026-12-14-1800.json', type: 'application/json' });

  const phone = await browser.newContext();
  const other = await phone.newPage();
  await other.goto(site.url);
  await expect(other.getByRole('button', { name: /^Push A/ })).toContainText('Not done yet');
  await other.getByRole('navigation').getByRole('link', { name: 'Settings' }).tap();
  const chooser = other.getByLabel('Import backup');

  // A damaged file is refused and changes nothing.
  await chooser.setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from(file!.text.replace('"reps":10', '"reps":"ten"')),
  });
  await expect(other.getByRole('alert')).toHaveText(/damaged \(sets, row 1: reps\)\. Nothing on this phone has changed\./);

  await chooser.setInputFiles({ name: file!.name, mimeType: file!.type, buffer: Buffer.from(file!.text) });
  const preview = other.getByRole('dialog');
  await expect(preview.getByRole('row')).toHaveText([/In the file\s*Here now/, 'Sessions10', 'Sets10', 'Workouts44', 'Exercises1717']);
  await preview.getByRole('button', { name: 'Cancel' }).tap();
  await other.getByRole('navigation').getByRole('link', { name: 'Workouts' }).tap();
  await expect(other.getByRole('button', { name: /^Push A/ })).toContainText('Not done yet');

  await other.getByRole('navigation').getByRole('link', { name: 'Settings' }).tap();
  await chooser.setInputFiles({ name: file!.name, mimeType: file!.type, buffer: Buffer.from(file!.text) });
  await preview.getByRole('button', { name: 'Replace' }).tap();
  await expect(other.getByText('Backup imported.')).toBeVisible();
  await other.getByRole('navigation').getByRole('link', { name: 'History' }).tap();
  await other.getByRole('link', { name: /^Push A/ }).tap();
  await expect(other.getByRole('main')).toContainText('50 × 10');
  await phone.close();
});

test('closing the share sheet does not count as a backup', async ({ app, page }) => {
  await fakeShareSheet(page, 'dismissed');
  await app.launch();
  await app.openTab('Settings');
  await page.getByRole('button', { name: 'Export backup' }).tap();
  await page.waitForTimeout(200);
  await expect(page.getByText('No backup yet.')).toBeVisible();
});

test('if Safari wants a fresh tap, the prepared file waits for one', async ({ app, page }) => {
  await fakeShareSheet(page, 'too slow, then saved');
  await app.launch();
  await app.openTab('Settings');
  await page.getByRole('button', { name: 'Export backup' }).tap();
  await page.getByRole('button', { name: 'Backup is ready. Tap to save it' }).tap();
  await expect(page.getByText(/^Last backup today/)).toBeVisible();
  expect(await sharedFiles(page)).toHaveLength(1);
});

test('without file sharing, backups and CSV download normally', async ({ app, page }) => {
  await page.addInitScript(() => Object.assign(navigator, { canShare: undefined }));
  await app.launch();
  await app.quickSession('Push A', [['Pec deck', '52.5', '10']]);
  await app.openTab('Settings');

  const backup = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).tap();
  const json = JSON.parse(await readFile(await (await backup).path(), 'utf8'));
  expect(json).toMatchObject({ app: 'gym-log', schemaVersion: 1 });
  expect(json.data.sets).toHaveLength(1);

  const csv = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export sets as CSV' }).tap();
  const file = await csv;
  expect(file.suggestedFilename()).toMatch(/^gym-log-.*\.csv$/);
  expect(await readFile(await file.path(), 'utf8')).toMatch(/Push A,Pec deck,1,working,1,52\.5,10/);
});

test('the reminder shows after 14 days and leads to the backup', async ({ app, page }) => {
  await app.setTime('2026-12-01T18:00:00-05:00');
  await app.launch();
  await app.quickSession('Push A', [['Pec deck', '50', '10']]);
  await app.setTime('2026-12-14T18:00:00-05:00');
  await app.launch();
  await expect(page.getByText('No backup yet.')).toHaveCount(0);
  await app.setTime('2026-12-15T18:00:00-05:00');
  await app.launch();
  await page.getByRole('link', { name: /^No backup yet/ }).tap();
  await expect(page.getByText('Time for a new backup.')).toBeVisible();
});
