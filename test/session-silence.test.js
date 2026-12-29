// AC-03, AC-18, FR-14: a failure the adapter swallows must not reach the console, because the
// error text can name local paths or quote a session file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fixtureHome } from './helpers.js';

const { listSessions } = await import('../lib/claude/index.js');

function tempHome(t) {
  const home = realpathSync.native(mkdtempSync(join(tmpdir(), 'aod-silence-')));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  process.env.CLAUDE_HOME = home;
  t.after(() => { process.env.CLAUDE_HOME = fixtureHome; });
  return home;
}

function put(home, path) {
  const file = join(home, 'projects', path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '{}\n');
  return file;
}

// Taken before any patching: a second patch of one function must not be what gets restored.
const realFs = { ...fs };

// Makes `name` fail for `path` only; `hit` proves that the failure really happened.
function failOn(t, name, path, hit) {
  const original = fs[name];
  const replacement = (first, ...rest) => {
    if (first === path) {
      hit.count += 1;
      throw Object.assign(new Error(`denied: ${path}`), { code: 'EACCES' });
    }
    return original(first, ...rest);
  };
  replacement.native = original.native;
  fs[name] = replacement;
  syncBuiltinESMExports();
  t.after(() => {
    fs[name] = realFs[name];
    syncBuiltinESMExports();
  });
}

// Lists with both output streams captured, and requires that nothing was written to them.
function listSilently(t) {
  let printed = '';
  const mocks = [process.stdout, process.stderr].map((stream) => t.mock.method(stream, 'write', (chunk) => {
    printed += chunk;
    return true;
  }));
  let result;
  try {
    result = listSessions({ limit: 50 });
  } finally {
    for (const mock of mocks) mock.mock.restore();
  }
  assert.equal(printed, '', 'the console must stay silent');
  return result;
}

test('unreadable projects folder is not reported to the console', (t) => {
  const home = tempHome(t);
  writeFileSync(join(home, 'projects'), '');
  assert.equal(listSilently(t).status, 'unreadable');
});

test('failed project listing is not reported to the console', (t) => {
  const home = tempHome(t);
  put(home, '-p/a.jsonl');
  const hit = { count: 0 };
  failOn(t, 'readdirSync', join(home, 'projects', '-p'), hit);
  assert.equal(listSilently(t).skippedProjects, 1);
  assert.equal(hit.count, 1);
});

test('failed metadata read is not reported to the console', (t) => {
  const home = tempHome(t);
  const file = put(home, '-p/a.jsonl');
  const hit = { count: 0 };
  failOn(t, 'lstatSync', file, hit);
  assert.equal(listSilently(t).skippedFiles, 1);
  assert.equal(hit.count, 1);
});

test('rejected link is not reported to the console', (t) => {
  const home = tempHome(t);
  put(home, '-p/a.jsonl');
  try {
    symlinkSync(join(home, 'absent.jsonl'), join(home, 'projects', '-p', 'gone.jsonl'));
  } catch {
    return t.skip('this system does not allow creating symbolic links');
  }
  assert.equal(listSilently(t).rejectedLinks, 1);
});

test('failed content open is not reported to the console', (t) => {
  const home = tempHome(t);
  const file = put(home, '-p/a.jsonl');
  const hit = { count: 0 };
  failOn(t, 'openSync', file, hit);
  assert.equal(listSilently(t).sessions[0].derived, true);
  assert.equal(hit.count, 1);
});

test('failed close is not reported to the console', (t) => {
  const home = tempHome(t);
  put(home, '-p/a.jsonl');
  let closes = 0;
  const original = fs.closeSync;
  fs.closeSync = (fd) => {
    original(fd);
    closes += 1;
    throw Object.assign(new Error('io'), { code: 'EIO' });
  };
  syncBuiltinESMExports();
  t.after(() => {
    fs.closeSync = realFs.closeSync;
    syncBuiltinESMExports();
  });
  assert.equal(listSilently(t).total, 1);
  assert.equal(closes, 1);
});
