import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { chmodSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import './helpers.js';
import { fixtureHome } from './helpers.js';

const { listSessions } = await import('../lib/claude/index.js');

const EMPTY = { status: 'ok', sessions: [], total: 0, skippedProjects: 0, skippedFiles: 0, rejectedLinks: 0 };
const UNREADABLE = { ...EMPTY, status: 'unreadable' };

const locked = [];

function tempDir(t) {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'aod-fail-')));
  // Hooks run in the order they were added, so permissions are restored here, before removal.
  t.after(() => {
    for (const path of locked.splice(0)) chmodSync(path, 0o700);
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

function useHome(t, home = tempDir(t)) {
  process.env.CLAUDE_HOME = home;
  // Hooks run first-in, first-out, so every hook restores the same value.
  t.after(() => { process.env.CLAUDE_HOME = fixtureHome; });
  return home;
}

function put(home, path) {
  const file = join(home, 'projects', path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '');
  return file;
}

// Replaces a node:fs function, including for modules that import it by name.
// Taken before any patching: a second patch of one function must not be what gets restored.
const realFs = { ...fs };

function intercept(t, name, replacement) {
  const original = fs[name];
  fs[name] = (...args) => replacement(original, ...args);
  syncBuiltinESMExports();
  t.after(() => {
    fs[name] = realFs[name];
    syncBuiltinESMExports();
  });
}

const denied = () => Object.assign(new Error('denied'), { code: 'EACCES' });

function link(t, target, path, type) {
  try {
    symlinkSync(target, path, type);
    return true;
  } catch {
    t.skip('this system does not allow creating symbolic links');
    return false;
  }
}

// Removes the permission to list `dir`; false when the system ignores that (Windows, root).
function lockDir(t, dir) {
  chmodSync(dir, 0o000);
  locked.push(dir);
  try {
    readdirSync(dir);
  } catch {
    return true;
  }
  t.skip('this system still lists a folder without read permission');
  return false;
}

const list = () => listSessions({ limit: 50 });
const ids = (result) => result.sessions.map((s) => s.sessionId);

test('missing home, missing projects or dangling root link is empty', async (t) => {
  await t.test('no home', (t) => {
    useHome(t, join(tempDir(t), 'absent'));
    assert.deepEqual(list(), EMPTY);
  });
  await t.test('no projects folder', (t) => {
    useHome(t);
    assert.deepEqual(list(), EMPTY);
  });
  await t.test('projects points nowhere', (t) => {
    const home = useHome(t);
    if (!link(t, join(home, 'absent'), join(home, 'projects'), 'junction')) return;
    assert.deepEqual(list(), EMPTY);
  });
});

test('no eligible files is empty', (t) => {
  const home = useHome(t);
  mkdirSync(join(home, 'projects'));
  assert.deepEqual(list(), EMPTY);
  put(home, '-p/agent-a.jsonl');
  put(home, '-p/s/subagents/agent-b.jsonl');
  assert.deepEqual(list(), EMPTY);
});

test('file in place of projects or home is unreadable', async (t) => {
  await t.test('projects is a file', (t) => {
    const home = useHome(t);
    writeFileSync(join(home, 'projects'), '');
    assert.deepEqual(list(), UNREADABLE);
  });
  await t.test('home is a file', (t) => {
    const file = join(tempDir(t), 'home');
    writeFileSync(file, '');
    useHome(t, file);
    assert.deepEqual(list(), UNREADABLE);
  });
});

test('link loop at the root is unreadable', (t) => {
  const home = useHome(t);
  if (!link(t, join(home, 'projects'), join(home, 'projects'), 'junction')) return;
  assert.deepEqual(list(), UNREADABLE);
});

test('projects folder without list permission is unreadable', (t) => {
  const home = useHome(t);
  put(home, '-p/a.jsonl');
  if (!lockDir(t, join(home, 'projects'))) return;
  assert.deepEqual(list(), UNREADABLE);
});

test('failing project listing is skipped and counted', (t) => {
  const home = useHome(t);
  put(home, '-bad/a.jsonl');
  put(home, '-good/b.jsonl');
  const logged = t.mock.method(console, 'error', () => {});
  intercept(t, 'readdirSync', (readdir, path, options) => {
    if (path === join(home, 'projects', '-bad')) throw denied();
    return readdir(path, options);
  });
  const result = list();
  assert.deepEqual(ids(result), ['b']);
  assert.deepEqual([result.status, result.total, result.skippedProjects, result.skippedFiles], ['ok', 1, 1, 0]);
  assert.equal(logged.mock.callCount(), 0);
});

test('project without list permission is skipped', (t) => {
  const home = useHome(t);
  put(home, '-bad/a.jsonl');
  put(home, '-good/b.jsonl');
  if (!lockDir(t, join(home, 'projects', '-bad'))) return;
  const result = list();
  assert.deepEqual(ids(result), ['b']);
  assert.equal(result.skippedProjects, 1);
});

test('file removed between listing and metadata is skipped', (t) => {
  const home = useHome(t);
  const gone = put(home, '-p/a.jsonl');
  put(home, '-p/b.jsonl');
  intercept(t, 'lstatSync', (lstat, path, options) => {
    if (path === gone) rmSync(gone, { force: true });
    return lstat(path, options);
  });
  const result = list();
  assert.deepEqual(ids(result), ['b']);
  assert.deepEqual([result.total, result.skippedProjects, result.skippedFiles], [1, 0, 1]);
});

// A session file, a link leading outside and a folder, all named like sessions.
function mixedProject(t, home) {
  const outside = join(tempDir(t), 'x.jsonl');
  writeFileSync(outside, '');
  put(home, '-p/a.jsonl');
  put(home, '-p/d.jsonl/inner');
  put(home, '-good/b.jsonl');
  return link(t, outside, join(home, 'projects', '-p', 'l.jsonl'));
}

function assertCountedByType(result) {
  assert.deepEqual(ids(result), ['b']);
  assert.deepEqual([result.skippedProjects, result.skippedFiles, result.rejectedLinks], [0, 1, 1]);
}

test('failing metadata is counted by entry type', (t) => {
  const home = useHome(t);
  if (!mixedProject(t, home)) return;
  intercept(t, 'lstatSync', (lstat, path, options) => {
    if (path.startsWith(join(home, 'projects', '-p') + sep)) throw denied();
    return lstat(path, options);
  });
  assertCountedByType(list());
});

test('project without search permission counts entries by type', (t) => {
  const home = useHome(t);
  if (!mixedProject(t, home)) return;
  const dir = join(home, 'projects', '-p');
  chmodSync(dir, 0o400); // the names can be listed, their metadata cannot
  locked.push(dir);
  try {
    lstatSync(join(dir, 'a.jsonl'));
    return t.skip('this system ignores folder permissions');
  } catch { /* metadata really is inaccessible */ }
  assertCountedByType(list());
});
