// Shared by the session-index suites: temporary agent homes, links, fs patches, captured output.
import fs, { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fixtureHome } from './helpers.js';

export const BASE = 1_700_000_000; // seconds

const locked = [];

// A folder whose permissions a test took away; they come back before the temp tree is removed.
export const restoreOnCleanup = (path) => locked.push(path);

export function tempDir(t) {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'aod-session-')));
  // Hooks run in the order they were added, so permissions are restored here, before removal.
  t.after(() => {
    for (const path of locked.splice(0)) chmodSync(path, 0o700);
    rmSync(dir, { recursive: true, force: true }); // removes links, not their targets
  });
  return dir;
}

export function useHome(t, home = tempDir(t)) {
  process.env.CLAUDE_HOME = home;
  // Hooks run first-in, first-out, so every hook restores the same value.
  t.after(() => { process.env.CLAUDE_HOME = fixtureHome; });
  return home;
}

export function write(file, { content = '', mtime = BASE } = {}) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  utimesSync(file, mtime, mtime);
  return file;
}

// `path` is relative to projects/; returns the absolute path.
export const put = (home, path, options) => write(join(home, 'projects', path), options);

// False, with the test marked as skipped, where the system does not allow links.
export function link(t, target, path, type) {
  try {
    mkdirSync(dirname(path), { recursive: true });
    symlinkSync(target, path, type);
    return true;
  } catch {
    t.skip('this system does not allow creating symbolic links');
    return false;
  }
}

// Taken before any patching: a second patch of one function must not be what gets restored.
const realFs = { ...fs };

// Replaces a node:fs function until the test ends, including for modules that import it by name.
export function intercept(t, name, replacement) {
  const original = fs[name];
  fs[name] = Object.assign((...args) => replacement(original, ...args), { native: original.native });
  syncBuiltinESMExports();
  t.after(() => {
    fs[name] = realFs[name];
    syncBuiltinESMExports();
  });
}

// Everything printed during the synchronous call `run`, through either stream.
export function printedBy(t, run) {
  let printed = '';
  const mocks = [process.stdout, process.stderr].map((stream) => t.mock.method(stream, 'write', (chunk) => {
    printed += chunk;
    return true;
  }));
  try {
    return { result: run(), printed };
  } finally {
    for (const mock of mocks) mock.mock.restore();
  }
}

// The argument of renderSessionIndex for a list that is complete and has no warnings.
export const viewModel = (sessions, extra = {}) => ({
  status: 'ok',
  sessions,
  total: sessions.length,
  skippedProjects: 0,
  skippedFiles: 0,
  rejectedLinks: 0,
  claudeHome: '/home/demo/.claude',
  invalidLimit: false,
  ...extra,
});
