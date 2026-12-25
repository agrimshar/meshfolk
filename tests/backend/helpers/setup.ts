import { afterAll } from 'vitest';
import { configureContract } from '../../../src/lib/api.ts';
import { closeWorld } from './world.ts';

// A field no schema names fails the test that met it: reading drops such fields, and a dropped
// one could be a leak that nobody sees (src/lib/contract/check.ts).
configureContract({ unknownFields: 'refuse' });

afterAll(async () => {
  await closeWorld();
});
