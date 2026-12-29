import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, linkSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { listSessions } from '../lib/claude/index.js';
import { BASE, link, restoreOnCleanup, tempDir, useHome, write } from './session-helpers.js';

const list = () => listSessions({ limit: 50 });
const rows = (result) => result.sessions.map((s) => `${s.projectPath} ${s.sessionId}`);

test('exactly four rejected links are counted and add no rows', (t) => {
  const home = tempDir(t);
  const outside = tempDir(t);
  useHome(t, home);
  const projects = join(home, 'projects');
  const one = write(join(projects, '-one', 'a.jsonl'), { mtime: BASE + 2 });
  write(join(projects, '-two', 'b.jsonl'), { mtime: BASE + 1 });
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
    restoreOnCleanup(dirname(target));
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
