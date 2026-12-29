import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fixtureHome } from './helpers.js';

const { listSessions } = await import('../lib/claude/index.js');

const BASE = 1_700_000_000;
const locked = [];

function tempDir(t) {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'aod-link-')));
  // Hooks run in the order they were added, so permissions are restored here, before removal.
  t.after(() => {
    for (const path of locked.splice(0)) chmodSync(path, 0o700);
    rmSync(dir, { recursive: true, force: true }); // removes links, not their targets
  });
  return dir;
}

function useHome(t, home) {
  process.env.CLAUDE_HOME = home;
  // Hooks run first-in, first-out, so every hook restores the same value.
  t.after(() => { process.env.CLAUDE_HOME = fixtureHome; });
}

function write(file, mtime = BASE) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '');
  utimesSync(file, mtime, mtime);
  return file;
}

function link(t, target, path, type) {
  try {
    mkdirSync(dirname(path), { recursive: true });
    symlinkSync(target, path, type);
    return true;
  } catch {
    t.skip('this system does not allow creating this symbolic link');
    return false;
  }
}

const list = () => listSessions({ limit: 50 });
const rows = (result) => result.sessions.map((s) => `${s.projectPath} ${s.sessionId}`);

test('exactly four rejected links are counted and add no rows', (t) => {
  const home = tempDir(t);
  const outside = tempDir(t);
  useHome(t, home);
  const projects = join(home, 'projects');
  const one = write(join(projects, '-one', 'a.jsonl'), BASE + 2);
  write(join(projects, '-two', 'b.jsonl'), BASE + 1);
  const nested = write(join(projects, '-one', 'a', 'subagents', 'agent-x.jsonl'));
  const external = write(join(outside, 'project', 'x.jsonl'));
  const links = [
    [one, join(projects, '-two', 'same.jsonl')], // accepted: a main session
    [external, join(projects, '-one', 'out.jsonl')],
    [nested, join(projects, '-one', 'nested.jsonl')],
    [join(projects, '-one', 'absent.jsonl'), join(projects, '-one', 'gone.jsonl')],
    [external, join(projects, '-one', 'latest')], // not a session name: foreign, not counted
    [join(projects, '-one'), join(projects, 'alias'), 'junction'], // accepted: a project folder
    [join(outside, 'project'), join(projects, 'elsewhere'), 'junction'],
  ];
  for (const [target, path, type] of links) if (!link(t, target, path, type)) return;

  const result = list();
  assert.deepEqual(rows(result), ['/one a', '/two b']);
  assert.equal(result.total, 2);
  assert.equal(result.rejectedLinks, 4);
  assert.deepEqual([result.skippedProjects, result.skippedFiles], [0, 0]);
});

test('each boundary condition rejects a link on its own', (t) => {
  const home = tempDir(t);
  useHome(t, home);
  const projects = join(home, 'projects');
  write(join(projects, '-one', 'a.jsonl'));
  const nested = write(join(projects, '-one', 'a', 'subagents', 'chat.jsonl')); // only its depth is wrong
  const service = write(join(projects, '-one', 'agent-x.jsonl')); // only its name is wrong
  const links = [
    [nested, join(projects, '-one', 'nested.jsonl')],
    [service, join(projects, '-one', 'service.jsonl')],
    [join(projects, '-one', 'a'), join(projects, 'deep'), 'junction'], // a folder below a project
  ];
  for (const [target, path, type] of links) if (!link(t, target, path, type)) return;

  const result = list();
  assert.deepEqual(rows(result), ['/one a']);
  assert.equal(result.rejectedLinks, 3);
});

test('looping or inaccessible link target is rejected', async (t) => {
  await t.test('loop', (t) => {
    const home = tempDir(t);
    useHome(t, home);
    const dir = join(home, 'projects', '-p');
    write(join(dir, 'a.jsonl'));
    if (!link(t, join(dir, 'loop.jsonl'), join(dir, 'loop.jsonl'))) return;
    const result = list();
    assert.equal(result.rejectedLinks, 1);
    assert.equal(result.total, 1);
  });
  await t.test('inaccessible', (t) => {
    const home = tempDir(t);
    const outside = tempDir(t);
    useHome(t, home);
    const target = write(join(outside, 'locked', 'x.jsonl'));
    const dir = join(home, 'projects', '-p');
    write(join(dir, 'a.jsonl'));
    if (!link(t, target, join(dir, 'closed.jsonl'))) return;
    chmodSync(dirname(target), 0o000);
    locked.push(dirname(target));
    try {
      statSync(target);
      return t.skip('this system ignores folder permissions');
    } catch { /* the target really is inaccessible */ }
    assert.equal(list().rejectedLinks, 1);
  });
});

test('hard links are listed as two sessions', (t) => {
  const home = tempDir(t);
  useHome(t, home);
  const file = write(join(home, 'projects', '-p', 'a.jsonl'));
  linkSync(file, join(home, 'projects', '-p', 'b.jsonl'));
  const result = list();
  assert.deepEqual(rows(result), ['/p a', '/p b']);
  assert.equal(result.rejectedLinks, 0);
});

test('symlinked agent home lists the same sessions', (t) => {
  const real = tempDir(t);
  write(join(real, 'projects', '-p', 'a.jsonl'));
  const home = join(tempDir(t), 'home');
  if (!link(t, real, home, 'junction')) return;
  useHome(t, real);
  const direct = list();
  useHome(t, home);
  assert.deepEqual(list(), direct);
  assert.equal(direct.total, 1);
});

test('letter case in the home or a link target does not move the boundary', (t) => {
  const base = tempDir(t);
  const outside = tempDir(t);
  const home = join(base, 'Home');
  const projects = join(home, 'projects');
  const session = write(join(projects, '-p', 'a.jsonl'));
  const external = write(join(outside, 'x.jsonl'));
  const otherHome = join(base, 'HOME');
  if (!existsSync(otherHome)) return t.skip('this file system is case-sensitive');
  const otherProjects = join(otherHome, 'projects');
  const links = [
    [session, join(projects, '-p', 'same.jsonl')],
    [join(otherProjects, '-p', 'a.jsonl'), join(projects, '-p', 'other.jsonl')],
    [join(otherProjects, '-p'), join(projects, 'alias'), 'junction'],
    [external, join(projects, '-p', 'out.jsonl')], // still outside, whatever the case
  ];
  for (const [target, path, type] of links) if (!link(t, target, path, type)) return;

  for (const spelling of [home, otherHome]) {
    useHome(t, spelling);
    const result = list();
    assert.deepEqual(rows(result), ['/p a'], spelling);
    assert.equal(result.rejectedLinks, 1, spelling);
  }
});

test('symlinked projects folder is the boundary', (t) => {
  const home = tempDir(t);
  const store = tempDir(t);
  const outside = tempDir(t);
  useHome(t, home);
  const real = join(store, 'projects');
  const session = write(join(real, '-p', 'a.jsonl'));
  const external = write(join(outside, 'x.jsonl'));
  if (!link(t, real, join(home, 'projects'), 'junction')) return;
  if (!link(t, session, join(real, '-p', 'inside.jsonl'))) return;
  if (!link(t, external, join(real, '-p', 'outside.jsonl'))) return;
  const result = list();
  assert.deepEqual(rows(result), ['/p a']);
  assert.equal(result.rejectedLinks, 1);
});
