import { expect, test } from './app.ts';

test('editing a workout changes the next session, not past ones', async ({ app, page }) => {
  await app.setTime('2026-12-14T18:00:00-05:00');
  await app.launch();
  await app.quickSession('Push A', [
    ['Pec deck', '50', '10'],
    ['Incline chest press', '60', '8'],
  ]);
  await app.openTab('History');
  await page.getByRole('link', { name: /^Push A/ }).tap();
  const session = page.getByRole('main');
  await expect(session.getByRole('heading', { level: 2 })).toHaveText(['1Pec deck', '2Incline chest press']);
  const before = await session.innerText();

  await app.launch();
  await page.getByRole('link', { name: 'Edit' }).tap();
  await page.getByRole('link', { name: 'Push A' }).tap();
  const exercises = page.getByRole('main').getByRole('button', { name: /^Edit / });

  // Rename the workout and an exercise.
  await page.getByRole('button', { name: 'Rename workout' }).tap();
  await page.getByRole('textbox', { name: 'Name' }).fill('Chest day');
  await page.getByRole('dialog').getByRole('button', { name: 'Rename' }).tap();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Chest day');
  await page.getByRole('button', { name: 'Edit Incline chest press' }).tap();
  await page.getByRole('button', { name: 'Rename', exact: true }).tap();
  await page.getByRole('textbox', { name: 'Name' }).fill('Pec deck');
  await page.getByRole('dialog').getByRole('button', { name: 'Rename' }).tap();
  await expect(page.getByRole('alert')).toHaveText('You already have an exercise called Pec deck.');
  await page.getByRole('textbox', { name: 'Name' }).fill('Incline press');
  await page.getByRole('dialog').getByRole('button', { name: 'Rename' }).tap();
  await expect(exercises.first()).toHaveText('Incline press');

  // Reorder, remove, replace and add.
  await page.getByRole('button', { name: 'Move Overhead cable triceps extension up' }).tap();
  await expect(exercises.nth(2)).toHaveText('Overhead cable triceps extension');
  await page.getByRole('button', { name: 'Edit Pec deck' }).tap();
  await page.getByRole('button', { name: 'Remove from Chest day' }).tap();
  await expect(exercises).toHaveCount(3);
  await page.getByRole('button', { name: 'Edit Cable lateral raise' }).tap();
  await page.getByRole('button', { name: 'Replace with another exercise' }).tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Cable flies' }).tap();
  await page.getByRole('button', { name: 'Add exercise' }).tap();
  await page.getByLabel('Search exercises, or type a new name').fill('Machine dips');
  await page.getByRole('button', { name: 'Create “Machine dips”' }).tap();
  await expect(exercises).toHaveText([
    'Incline press',
    'Cable flies',
    'Overhead cable triceps extension',
    'Machine dips',
  ]);

  // The past session reads exactly as it did.
  await app.openPage();
  await app.openTab('History');
  await page.getByRole('link', { name: /^Push A/ }).tap();
  await expect(session.getByRole('heading', { level: 2 })).toHaveText(['1Pec deck', '2Incline chest press']);
  expect(await session.innerText()).toBe(before);

  // The next session follows the edited workout, and the renamed exercise kept its history.
  await app.setTime('2026-12-21T18:00:00-05:00');
  await app.openPage();
  await page.getByRole('button', { name: /^Chest day/ }).tap();
  await expect(app.exerciseRow('Incline press')).toContainText('Last 60 × 8');
  await expect(app.exerciseRow('Machine dips')).toContainText('0 of 3');
});

test('deleting a workout keeps its sessions; an exercise with history is archived', async ({ app, page }) => {
  await app.launch();
  await app.quickSession('Pull B', [['Bayesian curl', '10', '12']]);
  await page.getByRole('link', { name: 'Edit' }).tap();
  await page.getByRole('link', { name: 'Pull B' }).tap();
  await page.getByRole('button', { name: 'Delete workout' }).tap();
  await expect(page.getByRole('dialog')).toContainText('Its past sessions stay in your history');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).tap();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit workouts');
  await expect(page.getByRole('link', { name: 'Pull B' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Workouts' }).tap();
  await app.openTab('History');
  await expect(page.getByRole('link', { name: /^Pull B/ })).toBeVisible();
  await page.getByLabel('Show sessions of').selectOption('Pull B (deleted)');
  await expect(page.getByRole('link', { name: /^Pull B/ })).toBeVisible();

  await app.openTab('Exercises');
  await app.openExercise('Bayesian curl');
  await page.getByRole('button', { name: 'Archive' }).tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).tap();
  await expect(page.getByRole('button', { name: 'Restore' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('10 × 12');

  await page.getByRole('button', { name: 'Back' }).tap();
  await page.getByText('Archived (1)').tap();
  await expect(app.exerciseRow('Bayesian curl')).toBeVisible();
});

test('past sessions can be corrected, or deleted after confirming', async ({ app, page }) => {
  await app.setTime('2026-12-14T18:00:00-05:00');
  await app.launch();
  await app.quickSession('Push A', [['Pec deck', '50', '10']]);
  await app.setTime('2026-12-15T09:00:00-05:00');
  await app.openTab('History');
  await page.getByRole('link', { name: /^Push A/ }).tap();
  await page.getByRole('button', { name: 'Edit' }).tap();

  await page.getByLabel('Started').fill('2026-12-16T07:30');
  await expect(page.getByRole('alert')).toHaveText('That start is in the future, so it was not saved.');
  await page.getByLabel('Started').fill('2026-12-13T07:30');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByLabel('Minutes').fill('45');
  await app.exerciseRow('Pec deck').tap();
  await app.type(app.weight('Working set 1'), '55');
  await page.getByRole('button', { name: 'Add a set to Working sets' }).tap();
  await app.logSet('Working set 2', '55', '8');
  await page.getByLabel('Note').fill('Felt easy');
  await page.getByRole('button', { name: 'Done', exact: true }).tap();
  await expect(app.exerciseRow('Pec deck')).toContainText('55 × 10, 55 × 8');
  await page.getByRole('button', { name: 'Done', exact: true }).tap();

  await expect(page.getByText('Sun 13 Dec, 07:30 to 08:15')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('55 × 10');
  await expect(page.getByRole('main')).toContainText('Felt easy');

  await page.getByRole('button', { name: 'Delete session' }).tap();
  await page.getByRole('button', { name: 'Cancel' }).tap();
  await expect(page.getByRole('main')).toContainText('55 × 10');
  await page.getByRole('button', { name: 'Delete session' }).tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).tap();
  await expect(page.getByText('Finished sessions will show up here.')).toBeVisible();
});
