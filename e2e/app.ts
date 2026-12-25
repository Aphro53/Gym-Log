import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { serveSite, type Site } from './server.ts';

/** The app as a person uses it: taps, typing, and what they can read on screen. */
export class GymApp {
  constructor(
    readonly page: Page,
    readonly site: Site,
    /** Errors and warnings so far. A test that causes one on purpose must take it out. */
    readonly problems: string[],
  ) {}

  /** Sets the phone's clock. */
  async setTime(time: string): Promise<void> {
    await this.page.clock.setFixedTime(new Date(time));
  }

  /** Opens the app the way iOS does: always at the start page. */
  async openPage(): Promise<void> {
    await this.page.goto(this.site.url);
    await expect(this.page.getByRole('heading', { name: 'Workouts', exact: true })).toBeVisible();
  }

  /** The same, with the starting workouts on screen. */
  async launch(): Promise<void> {
    await this.openPage();
    await expect(this.page.getByRole('button', { name: /^Push A/ })).toBeVisible();
  }

  async startWorkout(name: string): Promise<void> {
    await this.page.getByRole('button', { name: new RegExp(`^${name}`) }).tap();
    await expect(this.page.getByRole('heading', { name, exact: true })).toBeVisible();
  }

  exerciseRow(name: string): Locator {
    return this.page.getByRole('main').getByRole('link').filter({ hasText: name });
  }

  async openExercise(name: string): Promise<void> {
    await this.exerciseRow(name).tap();
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(name);
  }

  async backToList(): Promise<void> {
    await this.page.getByRole('button', { name: 'All exercises' }).tap();
    await expect(this.page.getByRole('button', { name: 'Finish' })).toBeVisible();
  }

  weight(set: string): Locator {
    return this.page.getByLabel(`${set}: weight in kg`);
  }

  reps(set: string): Locator {
    return this.page.getByLabel(`${set}: reps`);
  }

  tickBox(set: string): Locator {
    return this.page.getByRole('button', { name: `${set}: done` });
  }

  /** The whole line for a set, including last time's numbers and the result. */
  setLine(set: string): Locator {
    return this.page.getByRole('listitem').filter({ has: this.tickBox(set) });
  }

  /** Types key by key, like the iPhone keypad. */
  async type(field: Locator, text: string): Promise<void> {
    await field.tap();
    await this.page.waitForTimeout(20);
    await this.page.keyboard.type(text);
  }

  async tick(set: string): Promise<void> {
    await this.tickBox(set).tap();
    await expect(this.tickBox(set)).toHaveAttribute('aria-pressed', 'true');
  }

  async logSet(set: string, weight: string, reps: string): Promise<void> {
    await this.type(this.weight(set), weight);
    await this.type(this.reps(set), reps);
    await this.tick(set);
  }

  async saveWorkout(): Promise<void> {
    await this.page.getByRole('button', { name: 'Finish' }).tap();
    await expect(this.page.getByRole('heading', { name: 'Summary' })).toBeVisible();
    await this.page.getByRole('button', { name: 'Save workout' }).tap();
    await expect(this.page.getByRole('heading', { name: 'Workouts', exact: true })).toBeVisible();
  }

  /** A short session: one working set each for the exercises given. */
  async quickSession(workout: string, sets: Array<[exercise: string, weight: string, reps: string]>): Promise<void> {
    await this.startWorkout(workout);
    for (const [exercise, weight, reps] of sets) {
      await this.openExercise(exercise);
      await this.logSet('Working set 1', weight, reps);
      await this.backToList();
    }
    await this.saveWorkout();
  }

  async openTab(name: 'Workouts' | 'History' | 'Exercises' | 'Settings'): Promise<void> {
    await this.page.getByRole('navigation').getByRole('link', { name }).tap();
    await expect(this.page.getByRole('heading', { level: 1, name })).toBeVisible();
  }

  /** Waits until the service worker has stored everything the app needs. */
  async offlineReady(): Promise<void> {
    await this.page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const worker = registration.active!;
      if (worker.state === 'activated') return;
      await new Promise<void>((resolve) =>
        worker.addEventListener('statechange', () => worker.state === 'activated' && resolve()),
      );
    });
  }
}

export const test = base.extend<{ site: Site; app: GymApp }>({
  site: async ({}, use) => {
    const site = await serveSite();
    await use(site);
    await site.close();
  },
  app: async ({ page, site }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(String(error)));
    page.on('console', (message) => {
      // Looking for a new version is allowed to fail: that is what being offline means.
      if (message.location().url === `${site.url}sw.js`) return;
      if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
    });
    await use(new GymApp(page, site, problems));
    // Any error, warning or blocked network call fails the test.
    expect(problems).toEqual([]);
  },
});

export { expect };
