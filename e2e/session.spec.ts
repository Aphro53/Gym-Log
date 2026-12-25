import { expect, test } from './app.ts';

test('log a session, reload midway, resume, finish, repeat the workout and see the comparison', async ({ app, page }) => {
  await app.setTime('2026-12-14T18:05:00-05:00');
  await app.launch();
  await expect(page.getByRole('button', { name: /^Push A/ })).toContainText('Not done yet');

  // Week 1. The incline press is taken, so start with the third exercise.
  await app.startWorkout('Push A');
  await expect(app.exerciseRow('Incline chest press')).toContainText('0 of 4');
  await expect(app.exerciseRow('Pec deck')).toContainText('0 of 3');
  await app.openExercise('Pec deck');
  await app.logSet('Working set 1', '50', '10');
  await app.logSet('Working set 2', '50', '9');
  await app.type(app.weight('Working set 3'), '47,5');

  // Reload with a set half typed.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pec deck');
  await expect(app.weight('Working set 1')).toHaveValue('50');
  await expect(app.reps('Working set 2')).toHaveValue('9');
  await expect(app.tickBox('Working set 2')).toHaveAttribute('aria-pressed', 'true');
  await expect(app.weight('Working set 3')).toHaveValue('47.5');
  await expect(app.reps('Working set 3')).toHaveValue('');
  await expect(app.tickBox('Working set 3')).toHaveAttribute('aria-pressed', 'false');

  // iOS closed the app: it starts again from the home screen.
  await app.launch();
  await expect(page.getByRole('button', { name: /^Push A/ })).toContainText('In progress');
  const resume = page.getByRole('button', { name: /^Resume Push A/ });
  await expect(resume).toContainText('2 of 13 sets done');
  await resume.tap();
  await expect(app.exerciseRow('Pec deck')).toContainText('2 of 3');

  await app.openExercise('Incline chest press');
  await app.logSet('Warm-up set 1', '40', '10');
  await app.logSet('Working set 1', '62,5', '8');
  await app.logSet('Working set 2', '62.5', '8');
  await app.logSet('Working set 3', '60', '9');
  await app.backToList();
  await app.openExercise('Pec deck');
  await app.type(app.reps('Working set 3'), '10');
  await app.tick('Working set 3');
  await app.backToList();

  await app.setTime('2026-12-14T18:57:00-05:00');
  await page.getByRole('button', { name: 'Finish' }).tap();
  const summary = page.getByRole('main');
  await expect(summary).toContainText('Duration52 min');
  await expect(summary).toContainText('Working sets6');
  // 50×10 + 50×9 + 47.5×10 + 62.5×8 + 62.5×8 + 60×9, without the warm-up.
  await expect(summary).toContainText('Volume2,965 kg');
  await expect(summary.getByRole('heading', { level: 2 })).toHaveText(['1Pec deck', '2Incline chest press']);
  await expect(summary).toContainText('Not done Cable lateral raise, Overhead cable triceps extension');
  await page.getByRole('button', { name: 'Save workout' }).tap();
  await expect(page.getByRole('button', { name: /^Push A/ })).toContainText('Mon 14 Dec, today');
  await expect(page.getByRole('button', { name: /^Resume/ })).toHaveCount(0);

  // Week 2, in the usual order this time.
  await app.setTime('2026-12-21T18:00:00-05:00');
  await app.launch();
  await expect(page.getByRole('button', { name: /^Push A/ })).toContainText('Mon 14 Dec, 7 days ago');
  await app.startWorkout('Push A');
  await app.openExercise('Incline chest press');
  await expect(page.getByLabel('Last time', { exact: true })).toContainText('Last time Mon 14 Dec, Push A');
  await expect(app.setLine('Warm-up set 1')).toContainText('40 × 10');
  await expect(app.setLine('Working set 1')).toContainText('62.5 × 8');
  await expect(app.setLine('Working set 3')).toContainText('60 × 9');

  // Tapping last time's numbers copies them in, ready to adjust.
  await app.setLine('Working set 1').getByRole('button', { name: /^Copy last time/ }).tap();
  await expect(app.weight('Working set 1')).toHaveValue('62.5');
  await expect(app.reps('Working set 1')).toHaveValue('8');
  await app.type(app.weight('Working set 1'), '65');
  await app.tick('Working set 1');
  await expect(app.setLine('Working set 1')).toContainText('Better+2.5 kg');
  await app.setLine('Working set 2').getByRole('button', { name: /^Copy last time/ }).tap();
  await app.tick('Working set 2');
  await expect(app.setLine('Working set 2')).toContainText('Same');
  await app.logSet('Working set 3', '62.5', '8');
  await expect(app.setLine('Working set 3')).toContainText('Mixed+2.5 kg, −1 rep');
  await app.logSet('Warm-up set 1', '40', '8');
  await expect(app.setLine('Warm-up set 1')).toContainText('Worse−2 reps');

  // "Next" suggests, but the list is always one tap away.
  await expect(page.getByRole('button', { name: 'Next Cable lateral raise' })).toBeVisible();
  await app.backToList();
  await app.openExercise('Pec deck');
  await app.logSet('Working set 1', '50', '9');
  await app.backToList();

  await app.setTime('2026-12-21T18:45:00-05:00');
  await page.getByRole('button', { name: 'Finish' }).tap();
  await expect(summary).toContainText('Compared with Mon 14 Dec.');
  // Working sets only: the worse warm-up is shown on its line but not counted here.
  await expect(page.getByRole('list', { name: 'Working sets compared with last time' }).getByRole('listitem')).toHaveText([
    /Better.*1$/,
    /Worse.*1$/,
    /Same.*1$/,
    /Mixed.*1$/,
  ]);
  await expect(summary).toContainText('New record Heaviest weight, 65 kg');
  await page.getByRole('button', { name: 'Save workout' }).tap();

  // The history lists both, and compares the latest two by exercise, not position.
  await app.openTab('History');
  await expect(page.getByText('2 sessions')).toBeVisible();
  await page.getByRole('button', { name: 'Compare' }).tap();
  const press = page.locator('section').filter({ hasText: 'Incline chest press' });
  await expect(press).toContainText('done 2nd, then done 1st');
  await expect(press.getByRole('row')).toHaveText([
    /Set.*Mon 14 Dec.*Mon 21 Dec.*Change/,
    /W1.*40 × 10.*40 × 8.*Worse−2 reps/,
    /1.*62\.5 × 8.*65 × 8.*Better\+2\.5 kg/,
    /2.*62\.5 × 8.*62\.5 × 8.*Same/,
    /3.*60 × 9.*62\.5 × 8.*Mixed\+2\.5 kg, −1 rep/,
  ]);
  const pec = page.locator('section').filter({ hasText: 'Pec deck' });
  await expect(pec).toContainText('done 1st, then done 2nd');
  await expect(pec.getByRole('row').nth(1)).toHaveText(/50 × 10.*50 × 9.*Worse−1 rep/);
  await expect(pec.getByRole('row').nth(2)).toHaveText(/50 × 9.*–.*Not done/);
});

test('sets can be added, removed and switched between warm-up and working', async ({ app, page }) => {
  await app.launch();
  await app.startWorkout('Pull A');
  await app.openExercise('Reverse cable crossover');
  const labels = page.getByRole('button', { name: /set \d+: options$/ });
  await expect(labels).toHaveText(['1', '2', '3']);

  await page.getByRole('button', { name: 'Add a set to Warm-up sets' }).tap();
  await page.getByRole('button', { name: 'Add a set to Working sets' }).tap();
  await expect(labels).toHaveText(['W1', '1', '2', '3', '4']);

  await page.getByRole('button', { name: 'Working set 1: options' }).tap();
  await page.getByRole('button', { name: 'Make it a warm-up' }).tap();
  await expect(labels).toHaveText(['W1', 'W2', '1', '2', '3']);

  // An empty set goes at once; one with numbers asks first.
  await page.getByRole('button', { name: 'Remove a set from Working sets' }).tap();
  await expect(labels).toHaveText(['W1', 'W2', '1', '2']);
  await app.logSet('Working set 2', '7.5', '12');
  await page.getByRole('button', { name: 'Remove a set from Working sets' }).tap();
  await expect(page.getByRole('dialog')).toContainText('7.5 × 12 will be deleted.');
  await page.getByRole('button', { name: 'Cancel' }).tap();
  await expect(labels).toHaveText(['W1', 'W2', '1', '2']);
  await page.getByRole('button', { name: 'Remove a set from Working sets' }).tap();
  await page.getByRole('button', { name: 'Remove', exact: true }).tap();
  await expect(labels).toHaveText(['W1', 'W2', '1']);
});

test('a ticked set keeps its numbers, and a set without numbers cannot be ticked', async ({ app, page }) => {
  await app.launch();
  await app.startWorkout('Push A');
  await app.openExercise('Pec deck');

  await app.tickBox('Working set 1').tap();
  await expect(page.getByText('Enter the weight first.')).toBeVisible();
  await expect(app.weight('Working set 1')).toBeFocused();
  await expect(app.tickBox('Working set 1')).toHaveAttribute('aria-pressed', 'false');

  await app.logSet('Working set 1', '50', '10');
  await app.weight('Working set 1').tap();
  await page.waitForTimeout(20);
  await page.keyboard.press('Backspace');
  await expect(app.weight('Working set 1')).toHaveValue('');
  await app.weight('Working set 1').blur();
  await expect(app.weight('Working set 1')).toHaveValue('50');

  // Letters and second separators never get in.
  await app.type(app.weight('Working set 2'), '6a2,5.5');
  await expect(app.weight('Working set 2')).toHaveValue('62,55');
});

test('discarding a session asks first if anything was entered', async ({ app, page }) => {
  const discard = page.getByRole('button', { name: 'Discard session' });
  await app.launch();
  await app.startWorkout('Push A');
  await discard.tap();
  await expect(page.getByRole('button', { name: /^Push A/ })).toContainText('Not done yet');

  await app.startWorkout('Push A');
  await app.openExercise('Pec deck');
  await app.type(app.weight('Working set 1'), '50');
  await app.backToList();
  await discard.tap();
  await expect(page.getByRole('dialog')).toContainText('What you entered will be deleted for good.');
  await page.getByRole('button', { name: 'Cancel' }).tap();
  await expect(app.exerciseRow('Pec deck')).toBeVisible();

  // Nor does starting another workout drop it.
  await app.launch();
  await page.getByRole('button', { name: /^Push B/ }).tap();
  await expect(page.getByRole('dialog')).toContainText('Push A is not finished');
  await page.getByRole('button', { name: 'Resume Push A' }).last().tap();
  await discard.tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).tap();
  await expect(page.getByRole('button', { name: /^Push A/ })).toContainText('Not done yet');
});

test('a dropped database connection is retried, and a change that cannot be saved is reported', async ({ app, page }) => {
  // iOS can cut off the database while the app is in the background.
  const failWrites = (times: number) =>
    page.evaluate((count) => {
      const { put } = IDBObjectStore.prototype;
      let left = count;
      IDBObjectStore.prototype.put = function (...args) {
        if (left <= 0) return put.apply(this, args);
        left -= 1;
        throw new DOMException('Connection to Indexed Database server lost', 'UnknownError');
      };
    }, times);
  const warning = page.getByText('That change was not saved.');
  await app.launch();
  await app.startWorkout('Push A');
  await app.openExercise('Pec deck');

  await failWrites(1);
  await app.type(app.weight('Working set 1'), '5');
  await expect(warning).toHaveCount(0);
  await page.reload();
  await expect(app.weight('Working set 1')).toHaveValue('5');

  await failWrites(Infinity);
  await app.type(app.reps('Working set 1'), '9');
  await expect(warning).toBeVisible();
  expect(app.problems.splice(0)).toHaveLength(1);
  // It stays until dismissed, unlike other notices.
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'OK' }).tap();
  await expect(warning).toHaveCount(0);
});

test('skip and swap apply to this session only', async ({ app, page }) => {
  await app.launch();
  await app.startWorkout('Push A');
  await app.openExercise('Cable lateral raise');
  await page.getByRole('button', { name: 'Skip' }).tap();
  await expect(app.exerciseRow('Cable lateral raise')).toContainText('Skipped');

  await app.openExercise('Pec deck');
  await page.getByRole('button', { name: 'Swap' }).tap();
  await expect(page.getByRole('dialog').getByRole('button', { name: /^Incline chest press/ })).toBeDisabled();
  await page.getByRole('dialog').getByRole('button', { name: 'Cable flies' }).tap();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cable flies');
  await expect(page.getByText('Instead of Pec deck, this session only')).toBeVisible();
  await app.logSet('Working set 1', '15', '12');
  await app.backToList();
  await app.saveWorkout();

  await page.getByRole('link', { name: 'Edit' }).tap();
  await page.getByRole('link', { name: 'Push A' }).tap();
  await expect(page.getByRole('main').getByRole('button', { name: /^Edit / })).toHaveText([
    'Incline chest press',
    'Cable lateral raise',
    'Pec deck',
    'Overhead cable triceps extension',
  ]);
});

test('an exercise shared by two workouts falls back to the other one, and says so', async ({ app, page }) => {
  await app.setTime('2026-12-14T18:00:00-05:00');
  await app.launch();
  await app.quickSession('Push A', [['Cable lateral raise', '10', '12']]);

  await app.setTime('2026-12-16T18:00:00-05:00');
  await app.startWorkout('Push B');
  await app.openExercise('Cable lateral raise');
  const last = page.getByLabel('Last time', { exact: true });
  await expect(last).toContainText('Not done in Push B yet, so this is from Push A.');
  await expect(app.setLine('Working set 1')).toContainText('10 × 12');
  await app.logSet('Working set 1', '12.5', '10');
  await app.backToList();
  await app.saveWorkout();

  // Back in Push A: its own last time by default, Push B's with the toggle.
  await app.setTime('2026-12-18T18:00:00-05:00');
  await app.startWorkout('Push A');
  await app.openExercise('Cable lateral raise');
  await expect(last).toContainText('Last time Mon 14 Dec, Push A');
  await expect(app.setLine('Working set 1')).toContainText('10 × 12');
  await page.getByRole('button', { name: 'Any workout' }).tap();
  await expect(last).toContainText('Last time Wed 16 Dec, Push B');
  await expect(app.setLine('Working set 1')).toContainText('12.5 × 10');
});

test('forgetting to finish does not turn into a two-day workout', async ({ app, page }) => {
  await app.setTime('2026-12-14T18:00:00-05:00');
  await app.launch();
  await app.startWorkout('Push A');
  await app.setTime('2026-12-14T18:40:00-05:00');
  await app.openExercise('Pec deck');
  await app.logSet('Working set 1', '50', '10');
  await app.type(app.weight('Working set 2'), '50');
  await app.type(app.reps('Working set 2'), '9');

  await app.setTime('2026-12-16T09:00:00-05:00');
  await app.launch();
  await page.getByRole('button', { name: /^Resume Push A/ }).tap();
  await page.getByRole('button', { name: 'Finish' }).tap();
  await expect(page.getByText('Your last set was at 18:40')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Duration40 min');
  await expect(page.getByText('1 set has numbers but is not ticked.')).toBeVisible();
});
