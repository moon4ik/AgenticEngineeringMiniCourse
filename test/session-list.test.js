import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lstatSync } from 'node:fs';
import { basename, join } from 'node:path';
import { listSessions } from '../lib/claude/index.js';
import { fixtureHome } from './helpers.js';
import { sessionFiles } from './oracle.js';
import { BASE, intercept, put, useHome } from './session-helpers.js';

const list = (limit = 50) => listSessions({ limit });
const ids = (result) => result.sessions.map((s) => s.sessionId);

test('equal mtimes are ordered by project folder then file name', (t) => {
  const home = useHome(t);
  // Code-point order differs from locale order: "B" sorts before "a".
  for (const path of ['-c/a.jsonl', '-c/B.jsonl', '-a/z.jsonl', '-B/y.jsonl']) put(home, path);
  for (let i = 0; i < 3; i++) assert.deepEqual(ids(list()), ['y', 'z', 'B', 'a']);
});

// Some disks already list names in order, which would hide a missing tie-break; this one
// hands them over reversed.
test('equal mtimes keep their order when the disk lists names in reverse', (t) => {
  const home = useHome(t);
  for (const path of ['-c/a.jsonl', '-c/B.jsonl', '-a/z.jsonl', '-B/y.jsonl']) put(home, path);
  let reversed = 0;
  intercept(t, 'readdirSync', (readdir, ...args) => {
    reversed += 1;
    return readdir(...args).reverse();
  });
  assert.deepEqual(ids(list()), ['y', 'z', 'B', 'a']);
  assert.ok(reversed > 0, 'precondition: the listing went through the reversed reader');
});

test('one millisecond decides order within the same shown minute', (t) => {
  const home = useHome(t);
  put(home, '-p/a.jsonl', { mtime: BASE + 0.1235 });
  put(home, '-p/b.jsonl', { mtime: BASE + 0.1245 });
  const result = list();
  assert.deepEqual(ids(result), ['b', 'a']);
  assert.equal(result.sessions[0].mtimeMs - result.sessions[1].mtimeMs, 1);
});

test('sub-millisecond difference is treated as a tie', (t) => {
  const home = useHome(t);
  const a = put(home, '-p/a.jsonl', { mtime: BASE + 0.1232 });
  const b = put(home, '-p/b.jsonl', { mtime: BASE + 0.1238 });
  const [first, second] = [a, b].map((f) => lstatSync(f, { bigint: true }));
  if (first.mtimeNs === second.mtimeNs) return t.skip('the file system does not keep sub-millisecond mtimes');
  assert.equal(first.mtimeMs, second.mtimeMs, 'precondition: same millisecond');
  assert.deepEqual(ids(list()), ['a', 'b']);
});

test('limit keeps only the newest rows and reports shown of total', (t) => {
  const home = useHome(t);
  for (let i = 1; i <= 6; i++) put(home, `-p${i % 3}/s${i}.jsonl`, { mtime: BASE + i });
  const result = list(3);
  assert.deepEqual(ids(result), ['s6', 's5', 's4']);
  assert.equal(result.total, 6);
});

test('the fixture tree yields its six sessions newest first', (t) => {
  useHome(t, fixtureHome);
  const expected = sessionFiles(join(fixtureHome, 'projects'), { exactDepth: 2 })
    .map((f) => ({ id: basename(f, '.jsonl'), stat: lstatSync(f) }))
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
  const result = list();
  assert.equal(result.status, 'ok');
  assert.deepEqual(ids(result), expected.map((e) => e.id));
  assert.deepEqual(result.sessions.map((s) => s.sizeBytes), expected.map((e) => e.stat.size));
  assert.deepEqual([result.total, result.skippedProjects, result.skippedFiles, result.rejectedLinks], [6, 0, 0, 0]);
});

test('nested, foreign and service files never become rows', (t) => {
  const home = useHome(t);
  put(home, '-p/one.jsonl', { mtime: BASE + 1 });
  put(home, '-p/two.jsonl', { mtime: BASE + 2 });
  for (const path of [
    'loose.jsonl',
    '-p/one/subagents/agent-a.jsonl',
    '-p/one/tool-results/out.jsonl',
    '-p/nested/deep.jsonl',
    '-p/folder.jsonl/inner.jsonl',
    '-p/agent-b.jsonl',
    '-p/one.orphaned-123.jsonl',
    '-p/one.jsonl.superseded-123',
    '-p/upper.JSONL',
    '-p/.jsonl',
    '-p/notes.txt',
  ]) put(home, path, { mtime: BASE + 100 });
  const result = list(2);
  assert.deepEqual(ids(result), ['two', 'one']);
  assert.deepEqual([result.total, result.skippedProjects, result.skippedFiles, result.rejectedLinks], [2, 0, 0, 0]);
});

test('folders without cwd show derived paths', (t) => {
  const home = useHome(t);
  put(home, '-Users-demo-sources-checkout-api/a.jsonl', { mtime: BASE + 2.5, content: '{}\n' });
  put(home, 'C--Users-demo/b.jsonl', { mtime: BASE + 1 });
  const [posix, windows] = list().sessions;
  assert.deepEqual(posix, {
    sessionId: 'a',
    projectName: null,
    projectPath: '/Users/demo/sources/checkout/api',
    derived: true,
    sizeBytes: 3,
    mtimeMs: (BASE + 2.5) * 1000,
  });
  assert.equal(windows.projectPath, 'C:/Users/demo');
  assert.equal(windows.projectName, null);
  assert.equal(windows.derived, true);
});

test('direction override in names becomes a replacement character', (t) => {
  const home = useHome(t);
  put(home, '-pro\u202Eject/ses\u202Esion.jsonl');
  const [row] = list().sessions;
  assert.equal(row.sessionId, 'ses\uFFFDsion');
  assert.equal(row.projectPath, '/pro\uFFFDject');
});

test('non-uuid session file is listed', (t) => {
  const home = useHome(t);
  put(home, '-p/my-session.jsonl');
  assert.deepEqual(ids(list()), ['my-session']);
});

test('a missing projects folder is an empty list', (t) => {
  useHome(t);
  assert.deepEqual(list(), {
    status: 'ok', sessions: [], total: 0, skippedProjects: 0, skippedFiles: 0, rejectedLinks: 0,
  });
});
