// One line per check, numbered screenshots, and the exit code.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export function createReport(out) {
  mkdirSync(out, { recursive: true });
  const t0 = Date.now();
  const results = [];
  const lines = [];
  let shotNo = 0;

  const stamp = () => `${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s`;
  const print = (line) => {
    lines.push(line);
    console.log(line);
  };

  /** Record a result. ok: true | false | 'skip'. */
  function record(name, ok, detail = '') {
    const tag = ok === 'skip' ? 'SKIP' : ok ? 'PASS' : 'FAIL';
    results.push({ name, ok, detail });
    print(`${stamp()} ${tag} ${name}${detail ? ` -- ${String(detail).replace(/\s+/g, ' ').slice(0, 600)}` : ''}`);
    return ok === true;
  }

  /** Run fn; a throw is a FAIL with its message. fn returns a detail string (or nothing). */
  async function check(name, fn) {
    try {
      const detail = await fn();
      return record(name, true, detail ?? '');
    } catch (e) {
      return record(name, false, e?.message ?? String(e));
    }
  }

  function note(text) {
    print(`${stamp()} .... ${text}`);
  }

  /** Screenshot into the out folder as NN-name.png. Never throws. */
  async function shot(page, name) {
    if (!page || page.isClosed()) return null;
    shotNo += 1;
    const file = path.join(out, `${String(shotNo).padStart(3, '0')}-${name}.png`);
    try {
      await page.screenshot({ path: file });
      return file;
    } catch {
      return null;
    }
  }

  function finish(extra = {}) {
    const failed = results.filter((r) => r.ok === false);
    const skipped = results.filter((r) => r.ok === 'skip');
    const passed = results.filter((r) => r.ok === true);
    print(`${stamp()} DONE ${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped. Out: ${out}`);
    writeFileSync(path.join(out, 'results.json'), JSON.stringify({ results, ...extra }, null, 2));
    writeFileSync(path.join(out, 'log.txt'), lines.join('\n') + '\n');
    return failed.length === 0;
  }

  return { check, record, note, shot, finish, results, out };
}

/** Fail with a message when the condition is false. */
export function expect(cond, message) {
  if (!cond) throw new Error(message);
}
