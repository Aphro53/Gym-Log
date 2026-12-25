import { DATA_TABLES, type Dataset } from '../data/types.ts';
import { latestVersion, migrateDataset, SCHEMA, type SchemaVersion } from '../data/migrations.ts';
import { UserError } from '../data/errors.ts';

const APP = 'gym-log';

export interface BackupFile {
  app: typeof APP;
  /** The database version the data was exported from. Older files are migrated on import. */
  schemaVersion: number;
  exportedAt: string;
  data: Dataset;
}

export function buildBackup(data: Dataset, now: Date, schema: SchemaVersion[] = SCHEMA): BackupFile {
  return { app: APP, schemaVersion: latestVersion(schema), exportedAt: now.toISOString(), data };
}

export interface BackupSummary {
  workouts: number;
  exercises: number;
  sessions: number;
  sets: number;
  firstSession: string | null;
  lastSession: string | null;
}

export interface BackupContents {
  exportedAt: string;
  data: Dataset;
  summary: BackupSummary;
}

type Check = (value: unknown) => boolean;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text: Check = (value) => typeof value === 'string';
const filledText: Check = (value) => typeof value === 'string' && value.trim() !== '';
const trueOrFalse: Check = (value) => typeof value === 'boolean';
const wholeFrom =
  (min: number): Check =>
  (value) =>
    Number.isInteger(value) && (value as number) >= min;
const utcTime: Check = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
  !Number.isNaN(Date.parse(value));
const kilograms: Check = (value) => typeof value === 'number' && value >= 0 && value < 10000;
const orNull =
  (check: Check): Check =>
  (value) =>
    value === null || check(value);
const oneOf =
  (...options: string[]): Check =>
  (value) =>
    options.includes(value as string);
const exerciseRef: Check = (value) =>
  isObject(value) && filledText(value.exerciseId) && filledText(value.exerciseName);

/** What every field must look like. The type makes sure no field is left out. */
const FIELDS: { [Table in keyof Dataset]: Record<keyof Dataset[Table][number], Check> } = {
  exercises: { id: filledText, name: filledText, createdAt: utcTime, archivedAt: orNull(utcTime) },
  workouts: { id: filledText, name: filledText, order: wholeFrom(0), createdAt: utcTime },
  workoutExercises: { id: filledText, workoutId: filledText, exerciseId: filledText, order: wholeFrom(0) },
  sessions: {
    id: filledText,
    workoutId: filledText,
    workoutName: filledText,
    status: oneOf('active', 'finished'),
    startedAt: utcTime,
    finishedAt: orNull(utcTime),
  },
  sessionExercises: {
    id: filledText,
    sessionId: filledText,
    exerciseId: filledText,
    exerciseName: filledText,
    order: wholeFrom(0),
    performedOrder: orNull(wholeFrom(1)),
    skipped: trueOrFalse,
    note: text,
    swappedFrom: orNull(exerciseRef),
  },
  sets: {
    id: filledText,
    sessionExerciseId: filledText,
    order: wholeFrom(0),
    kind: oneOf('warmup', 'working'),
    weight: orNull(kilograms),
    reps: orNull(wholeFrom(1)),
    completedAt: orNull(utcTime),
  },
};

const damaged = (detail: string): UserError => new UserError(`This backup is damaged (${detail}).`);

/** Checks every row and keeps only the fields the app knows. */
function checkRows(data: unknown): Dataset {
  if (!isObject(data)) throw damaged('it has no data');
  const clean: Record<string, unknown[]> = {};
  for (const table of DATA_TABLES) {
    const rows = data[table];
    if (!Array.isArray(rows)) throw damaged(`${table} is missing`);
    const fields = Object.entries(FIELDS[table]) as Array<[string, Check]>;
    clean[table] = rows.map((row: unknown, i) => {
      if (!isObject(row)) throw damaged(`${table}, row ${i + 1}`);
      for (const [field, check] of fields) {
        if (!check(row[field])) throw damaged(`${table}, row ${i + 1}: ${field}`);
      }
      return Object.fromEntries(fields.map(([field]) => [field, row[field]]));
    });
  }
  return clean as unknown as Dataset;
}

/** Checks that rows agree with each other, so an import can never leave loose ends. */
function checkLinks(data: Dataset): void {
  const ids = Object.fromEntries(
    DATA_TABLES.map((table) => {
      const all = new Set(data[table].map((row) => row.id));
      if (all.size !== data[table].length) throw damaged(`${table} has repeated ids`);
      return [table, all];
    }),
  ) as Record<keyof Dataset, Set<string>>;

  const requireUnique = (table: string, keys: string[]): void => {
    if (new Set(keys).size !== keys.length) throw damaged(`${table} lists an exercise twice`);
  };

  for (const row of data.workoutExercises) {
    if (!ids.workouts.has(row.workoutId) || !ids.exercises.has(row.exerciseId)) {
      throw damaged('a workout points to something that is missing');
    }
  }
  requireUnique('workoutExercises', data.workoutExercises.map((row) => `${row.workoutId} ${row.exerciseId}`));

  for (const row of data.sessionExercises) {
    if (!ids.sessions.has(row.sessionId) || !ids.exercises.has(row.exerciseId)) {
      throw damaged('a session points to something that is missing');
    }
  }
  requireUnique('sessionExercises', data.sessionExercises.map((row) => `${row.sessionId} ${row.exerciseId}`));

  for (const row of data.sets) {
    if (!ids.sessionExercises.has(row.sessionExerciseId)) throw damaged('a set belongs to no session');
    if (row.completedAt !== null && (row.weight === null || row.reps === null)) {
      throw damaged('a finished set has no weight or reps');
    }
  }

  if (data.sessions.some((row) => (row.status === 'finished') !== (row.finishedAt !== null))) {
    throw damaged('a session has no clear end');
  }
  if (data.sessions.filter((row) => row.status === 'active').length > 1) {
    throw damaged('more than one session is unfinished');
  }
}

/**
 * Reads and fully checks a backup without touching the database. Throws a
 * UserError with a readable reason if anything is wrong.
 */
export function readBackup(contents: string, schema: SchemaVersion[] = SCHEMA): BackupContents {
  let file: unknown;
  try {
    file = JSON.parse(contents);
  } catch {
    throw new UserError('This is not a Gym Log backup.');
  }
  if (!isObject(file) || file.app !== APP) throw new UserError('This is not a Gym Log backup.');
  if (!wholeFrom(1)(file.schemaVersion) || !utcTime(file.exportedAt)) throw damaged('its header');

  const version = file.schemaVersion as number;
  if (version > latestVersion(schema)) {
    throw new UserError('This backup comes from a newer version of Gym Log. Update the app, then try again.');
  }

  let migrated: unknown;
  try {
    migrated = migrateDataset(file.data as Dataset, version, schema);
  } catch {
    throw damaged('it could not be updated to this version');
  }
  const data = checkRows(migrated);
  checkLinks(data);

  const finished = data.sessions.filter((session) => session.status === 'finished');
  const dates = finished.map((session) => session.startedAt).sort();
  return {
    exportedAt: file.exportedAt as string,
    data,
    summary: {
      workouts: data.workouts.length,
      exercises: data.exercises.length,
      sessions: finished.length,
      sets: data.sets.filter((set) => set.completedAt !== null).length,
      firstSession: dates[0] ?? null,
      lastSession: dates.at(-1) ?? null,
    },
  };
}
