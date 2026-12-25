import 'fake-indexeddb/auto';

// A zone well away from UTC, with daylight saving, so a mix-up between stored
// UTC and displayed local time would show up in the tests.
process.env.TZ = 'America/New_York';
