import { expect, test } from './app.ts';

test('after one visit, the production build works with no server at all', async ({ app, page, site }) => {
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith(site.url) && !/^(blob|data):/.test(request.url())) elsewhere.push(request.url());
  });
  await app.launch();
  await app.offlineReady();

  await site.close();
  await expect(fetch(site.url)).rejects.toThrow();

  // Cold start, log, finish and look back, all with nothing to connect to.
  await page.reload();
  await expect(page.getByRole('button', { name: /^Push A/ })).toBeVisible();
  await app.startWorkout('Push A');
  await app.openExercise('Pec deck');
  await app.logSet('Working set 1', '50', '10');
  await page.reload();
  await expect(app.weight('Working set 1')).toHaveValue('50');
  await app.backToList();
  await app.saveWorkout();
  await app.openTab('Exercises');
  await app.openExercise('Pec deck');
  await expect(page.getByText('Heaviest weight')).toBeVisible();
  await app.launch();
  await expect(page.getByRole('button', { name: /^Push A/ })).toContainText('today');

  expect(elsewhere).toEqual([]);
});

test('an update waits for the session to end, then installs on request with all data intact', async ({ app, page, site }) => {
  await app.launch();
  await app.offlineReady();
  await app.startWorkout('Push A');
  await app.openExercise('Pec deck');
  await app.logSet('Working set 1', '50', '10');

  site.publishUpdate();
  await app.launch();
  const updateWaiting = () => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
  await expect.poll(updateWaiting).toBe(true);
  await expect(page.getByRole('button', { name: /^Resume Push A/ })).toBeVisible();
  const prompt = page.getByText('A new version is ready.');
  await expect(prompt).toHaveCount(0);

  // Anything that reloads the page would lose this mark.
  await page.evaluate(() => Object.assign(window, { mark: 'same page' }));
  const mark = () => page.evaluate(() => (window as Window & { mark?: string }).mark);
  await page.getByRole('button', { name: /^Resume Push A/ }).tap();
  await app.openExercise('Pec deck');
  await app.logSet('Working set 2', '50', '9');
  await app.backToList();
  await app.saveWorkout();
  await expect(prompt).toBeVisible();
  expect(await mark()).toBe('same page');

  await page.getByRole('button', { name: 'Update' }).tap();
  // Unlike a poll with evaluate, this survives the reload it is waiting for.
  await page.waitForFunction(() => !('mark' in window));
  await expect(page.getByRole('button', { name: /^Push A/ })).toContainText('today');
  await expect(prompt).toHaveCount(0);
  await app.openTab('History');
  await page.getByRole('link', { name: /^Push A/ }).tap();
  await expect(page.getByRole('main')).toContainText('50 × 9');
});
