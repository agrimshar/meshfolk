import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { isFilledIn, missingFacts, reportCopyDays } from './owner';

const migrations = path.resolve(__dirname, '../../../supabase/migrations');

describe('the facts only the owner knows', () => {
  it('count as missing while they stand in square brackets', () => {
    expect(isFilledIn('[Postal address]')).toBe(false);
    expect(isFilledIn(' ')).toBe(false);
    expect(isFilledIn('help@example.com')).toBe(true);
    expect(missingFacts({ operator: '[Name]', helpEmail: 'help@example.com', law: '' })).toEqual(['operator', 'law']);
  });

  it('say how long a copy of a report is kept as the newest migration does', () => {
    const days = readdirSync(migrations)
      .sort()
      .flatMap((file) => [
        ...readFileSync(path.join(migrations, file), 'utf8').matchAll(/delete from private\.kept_reports k where k\.reported_at <= now\(\) - interval '(\d+) days'/g),
      ])
      .map((m) => Number(m[1]));
    expect(days.at(-1)).toBe(reportCopyDays);
  });
});
