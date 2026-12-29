// AC-03, AC-18, FR-14: a failure the adapter swallows must not reach the console, because the
// error text can name local paths or quote a session file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { listSessions } from '../lib/claude/index.js';
import { intercept, link, printedBy, put as putAt, useHome } from './session-helpers.js';

const put = (home, path) => putAt(home, path, { content: '{}\n' });

// Makes `name` fail for `path` only; `hit` proves that the failure really happened.
function failOn(t, name, path, hit) {
  intercept(t, name, (original, first, ...rest) => {
    if (first === path) {
      hit.count += 1;
      throw Object.assign(new Error(`denied: ${path}`), { code: 'EACCES' });
    }
    return original(first, ...rest);
  });
}

// Lists with both output streams captured, and requires that nothing was written to them.
function listSilently(t) {
  const { result, printed } = printedBy(t, () => listSessions({ limit: 50 }));
  assert.equal(printed, '', 'the console must stay silent');
  return result;
}

test('unreadable projects folder is not reported to the console', (t) => {
  const home = useHome(t);
  writeFileSync(join(home, 'projects'), '');
  assert.equal(listSilently(t).status, 'unreadable');
});

test('failed project listing is not reported to the console', (t) => {
  const home = useHome(t);
  put(home, '-p/a.jsonl');
  const hit = { count: 0 };
  failOn(t, 'readdirSync', join(home, 'projects', '-p'), hit);
  assert.equal(listSilently(t).skippedProjects, 1);
  assert.equal(hit.count, 1);
});

test('failed metadata read is not reported to the console', (t) => {
  const home = useHome(t);
  const file = put(home, '-p/a.jsonl');
  const hit = { count: 0 };
  failOn(t, 'lstatSync', file, hit);
  assert.equal(listSilently(t).skippedFiles, 1);
  assert.equal(hit.count, 1);
});

test('rejected link is not reported to the console', (t) => {
  const home = useHome(t);
  put(home, '-p/a.jsonl');
  if (!link(t, join(home, 'absent.jsonl'), join(home, 'projects', '-p', 'gone.jsonl'))) return;
  assert.equal(listSilently(t).rejectedLinks, 1);
});

test('failed content open is not reported to the console', (t) => {
  const home = useHome(t);
  const file = put(home, '-p/a.jsonl');
  const hit = { count: 0 };
  failOn(t, 'openSync', file, hit);
  assert.equal(listSilently(t).sessions[0].derived, true);
  assert.equal(hit.count, 1);
});

test('failed close is not reported to the console', (t) => {
  const home = useHome(t);
  put(home, '-p/a.jsonl');
  let closes = 0;
  intercept(t, 'closeSync', (close, fd) => {
    close(fd);
    closes += 1;
    throw Object.assign(new Error('io'), { code: 'EIO' });
  });
  assert.equal(listSilently(t).total, 1);
  assert.equal(closes, 1);
});
