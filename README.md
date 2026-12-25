# Gym Log

A private workout log for one person, installed on an iPhone from Safari. It works offline, and your workouts stay on the phone. There is no account, server, sync or tracking. The only thing the app ever asks the network for is a newer version of itself, from the address it was installed from.

## Run it on a computer

You need [Node](https://nodejs.org) 22.12 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open the address it prints. The offline part only exists in the real build:

```bash
npm run build && npm run preview
```

`npm install` reports four "moderate" warnings. They are in the build tools, not in the app. Leave them: `npm audit fix --force` can break offline support.

## Test it

The end-to-end tests run the real build in WebKit, Safari's engine, at iPhone 17 size. Install that browser once:

```bash
npx playwright install webkit
```

Then run everything, or one part with `npm run typecheck`, `npm test` or `npm run e2e`:

```bash
npm run check
```

## Put it online with GitHub Pages

1. Create a repository on GitHub. On a free plan it has to be public for Pages to work. That makes the code public, not your workouts.
2. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Push this folder to the `main` branch.

Every push to `main` then runs all tests and publishes only if they pass. The address appears under **Settings > Pages**, usually `https://<your-name>.github.io/<repository>/`. The path is filled in automatically, so nothing needs editing.

If you pushed before step 2, the deploy step fails. Set the source, then use **Actions > Re-run failed jobs**.

**Updates:** the app looks for a new version each time it opens and shows an **Update** button. It never appears during a session, and nothing reloads until you tap it. Your data stays.

**Keep the address.** A different repository name or domain means installing a new, empty app. Export a backup first if you change it.

## Install it on the iPhone

1. Open the address in **Safari**.
2. Tap **Share**, then **Add to Home Screen**. If you see **Open as Web App**, leave it on.
3. Open Gym Log from the Home Screen once while online. After that it works offline.

Log your workouts only in the installed app: Safari and the installed app keep separate data. Removing the app from the Home Screen deletes its data, so export a backup first.

## Back up and restore

Backups happen only when you tap export, and you choose where the file goes.

- **Export:** Settings > Export backup > Save to Files, then pick a folder. A copy kept only on the phone is lost with the phone, so put one somewhere else too. The app reminds you after 14 days or 8 sessions.
- **Restore:** Settings > Import backup, then pick the file. You see what is in it next to what is on the phone. **Replace** swaps everything for what is in the file. If the file is damaged, nothing changes.
- **New phone:** export on the old one, install the app on the new one, then import.
- **Spreadsheet:** Export sets as CSV has one line per completed set. It cannot be imported back.

## Good to know

- "Last time" skips sessions where you did not do that exercise.
- Sets you did not tick are left out when you save. The summary warns you if any of them have numbers.
- Warm-ups are compared with warm-ups, and never count towards volume, records, charts or estimated 1RM.
- For bodyweight exercises, enter 0 kg.
- One session can be unfinished at a time.

## Change the code

| Folder | What is in it |
| --- | --- |
| `src/logic` | Rules without a database: comparing sets, records, dates |
| `src/data` | The database, its versions, and everything that reads or writes it |
| `src/backup` | Export, import and CSV |
| `src/screens`, `src/ui` | What you see |
| `src/pwa` | Updates and storage protection |
| `tests`, `e2e` | Unit tests and end-to-end tests |

**Changing what is stored:** add a new version at the end of `SCHEMA` in `src/data/migrations.ts`, with a `migrate` function that turns the old data into the new. Never edit a version that is already on your phone. The same function upgrades old backups on import, so also update the field checks in `src/backup/backupFile.ts`. If a migration fails, the phone keeps its data as it was.
