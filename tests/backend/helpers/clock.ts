import { sleep } from './world.ts';

/** A time zone where it is this hour of the day now. */
export const zoneAt = (hour: number) => {
  const offset = ((hour - new Date().getUTCHours() + 36) % 24) - 12;
  return offset === 0 ? 'UTC' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
};

/** For a test that uses zoneAt: at the end of an hour it waits for the next, which then lasts through the test. */
export async function awayFromTheHour() {
  const left = 3_600_000 - (Date.now() % 3_600_000);
  if (left < 20_000) await sleep(left + 1000);
}
