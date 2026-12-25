import type { Page } from '@playwright/test';
import { expect, test } from './app.ts';

/** Controls smaller than 44 × 44, fields with small text, and anything wider than the screen. */
async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const root = document.querySelector('dialog[open]') ?? document.body;
    for (const element of root.querySelectorAll<HTMLElement>('a, button, input, select, textarea, summary, label.button')) {
      if (element.matches('.visually-hidden')) continue;
      const { width, height } = element.getBoundingClientRect();
      const name = element.getAttribute('aria-label') ?? element.textContent?.trim() ?? element.tagName;
      // Half a pixel of slack for fractional layout.
      if (width < 43.5 || height < 43.5) problems.push(`${name}: ${Math.round(width)} × ${Math.round(height)}`);
      if (element.matches('input, select, textarea') && Number.parseFloat(getComputedStyle(element).fontSize) < 16) {
        problems.push(`${name}: text under 16px, so Safari would zoom in`);
      }
    }
    if (document.documentElement.scrollWidth > innerWidth) problems.push('the page scrolls sideways');
    return problems;
  });
}

test('every screen has full-size tap targets, no zooming fields and no sideways scrolling', async ({ app, page }) => {
  await app.launch();
  await app.quickSession('Pull A', [['Chest-supported row (elbows in, vertical handles)', '1062.5', '100']]);
  await app.quickSession('Pull A', [['Chest-supported row (elbows in, vertical handles)', '1065.25', '88']]);

  const check = async (name: string): Promise<void> => {
    await page.waitForTimeout(300);
    expect.soft(await layoutProblems(page), name).toEqual([]);
  };
  await check('home');
  await app.startWorkout('Pull A');
  await check('session');
  await app.openExercise('Chest-supported row (elbows in, vertical handles)');
  await app.logSet('Working set 1', '1000.25', '100');
  await check('logging');
  await page.getByRole('button', { name: 'Working set 1: options' }).tap();
  await check('set options');
  await page.getByRole('button', { name: 'Cancel' }).tap();
  await page.getByRole('button', { name: 'Swap' }).tap();
  await check('exercise picker');
  await page.getByRole('button', { name: 'Cancel' }).tap();
  await app.backToList();
  await page.getByRole('button', { name: 'Finish' }).tap();
  await check('summary');
  await page.getByRole('button', { name: 'Save workout' }).tap();
  await app.openTab('History');
  await check('history');
  await page.getByRole('link', { name: /^Pull A/ }).first().tap();
  await check('past session');
  await page.getByRole('button', { name: 'Edit' }).tap();
  await check('edit past session');
  await page.getByRole('button', { name: 'Done' }).tap();
  await page.getByRole('button', { name: 'Compare' }).tap();
  await check('compare');
  await app.launch();
  await app.openTab('Exercises');
  await check('exercises');
  await app.openExercise('Chest-supported row (elbows in, vertical handles)');
  await check('exercise page');
  await page.getByRole('button', { name: 'Rename' }).tap();
  await check('rename');
  await page.getByRole('button', { name: 'Cancel' }).tap();
  await app.launch();
  await app.openTab('Settings');
  await check('settings');
  await app.openTab('Workouts');
  await page.getByRole('link', { name: 'Edit' }).tap();
  await check('edit workouts');
  await page.getByRole('link', { name: 'Pull A' }).tap();
  await check('edit workout');
});

test('fields open the right keypad, and focusing one selects its number', async ({ app, page }) => {
  await app.launch();
  await app.startWorkout('Push A');
  await app.openExercise('Pec deck');
  await expect(app.weight('Working set 1')).toHaveAttribute('inputmode', 'decimal');
  await expect(app.reps('Working set 1')).toHaveAttribute('inputmode', 'numeric');
  await app.type(app.weight('Working set 1'), '50');
  await app.type(app.reps('Working set 1'), '10');
  await app.weight('Working set 1').tap();
  await page.waitForTimeout(50);
  const selection = await app.weight('Working set 1').evaluate((field: HTMLInputElement) => [field.selectionStart, field.selectionEnd]);
  expect(selection).toEqual([0, 2]);
});

test('installs as a standalone app under the site’s sub-path', async ({ app, page, site }) => {
  await app.launch();
  const links = await page.evaluate(() => ({
    manifest: document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href,
    touchIcon: document.querySelector<HTMLLinkElement>('link[rel=apple-touch-icon]')!.href,
  }));
  expect(links).toEqual({ manifest: `${site.url}manifest.webmanifest`, touchIcon: `${site.url}apple-touch-icon.png` });

  const manifest = await (await fetch(links.manifest)).json();
  expect(manifest).toMatchObject({ name: 'Gym Log', display: 'standalone', start_url: '/gym-log/', scope: '/gym-log/' });
  const images = [links.touchIcon, ...manifest.icons.map((icon: { src: string }) => new URL(icon.src, links.manifest).href)];
  for (const url of images) expect((await fetch(url)).status, url).toBe(200);
});

test('the screen is kept awake during a session, and only then', async ({ app, page }) => {
  await page.addInitScript(() => {
    const awake = { locks: 0 };
    Object.assign(window, { awake });
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async () => {
          awake.locks += 1;
          const lock = {
            released: false,
            release: async () => {
              if (!lock.released) awake.locks -= 1;
              lock.released = true;
            },
          };
          return lock;
        },
      },
    });
  });
  const locks = () => page.evaluate(() => (window as unknown as { awake: { locks: number } }).awake.locks);
  await app.launch();
  expect(await locks()).toBe(0);
  await app.startWorkout('Push A');
  await expect.poll(locks).toBe(1);
  await app.openExercise('Pec deck');
  await app.logSet('Working set 1', '50', '10');
  await page.getByRole('link', { name: 'Progress' }).tap();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pec deck');
  expect(await locks()).toBe(1);
  await page.getByRole('button', { name: 'Back' }).tap();
  await app.backToList();
  await app.saveWorkout();
  await expect.poll(locks).toBe(0);
});

test('a long history opens a page at a time, and going back returns to the same place', async ({ app, page }) => {
  await app.setTime('2026-12-14T18:00:00-05:00');
  await app.launch();
  await app.quickSession('Push A', [['Pec deck', '50', '10']]);
  // Repeat that session 119 times, a day apart, straight in the database.
  await page.evaluate(async () => {
    const wait = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const db = await wait(indexedDB.open('gym-log'));
    const tables = ['sessions', 'sessionExercises', 'sets'];
    const tx = db.transaction(tables, 'readwrite');
    const [sessions, entries, sets] = await Promise.all(tables.map((name) => wait(tx.objectStore(name).getAll())));
    const session = sessions![0];
    const set = sets![0];
    const entry = entries!.find((row) => row.id === set.sessionExerciseId);
    for (let day = 1; day < 120; day += 1) {
      const at = new Date(Date.parse(session.startedAt) - day * 86_400_000).toISOString();
      const id = `session-${day}`;
      tx.objectStore('sessions').add({ ...session, id, startedAt: at, finishedAt: at });
      tx.objectStore('sessionExercises').add({ ...entry, id: `entry-${day}`, sessionId: id });
      tx.objectStore('sets').add({ ...set, id: `set-${day}`, sessionExerciseId: `entry-${day}`, completedAt: at });
    }
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  });
  await app.launch();
  await app.openTab('History');
  await expect(page.getByText('120 sessions')).toBeVisible();
  const rows = page.getByRole('main').getByRole('link');
  await expect(rows).toHaveCount(50);
  await page.getByRole('button', { name: 'Show older sessions' }).tap();
  await expect(rows).toHaveCount(100);

  await rows.nth(90).tap();
  await expect(page.getByRole('button', { name: 'Delete session' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).tap();
  await expect(rows).toHaveCount(100);
  await expect(rows.nth(90)).toBeInViewport();
});
