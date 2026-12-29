// Claude Code adapter. Reads ~/.claude, or whatever CLAUDE_HOME points at.
import { lstatSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { registerSource } from '../sources.js';

export function claudeHome() {
  return process.env.CLAUDE_HOME || join(homedir(), '.claude');
}

export function projectsDir() {
  return join(claudeHome(), 'projects');
}

// Control and text-direction characters can disguise a name on the page.
const UNSAFE = /[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

const clean = (text) => text.replace(UNSAFE, '\uFFFD');

function isSessionName(name) {
  return name.length > '.jsonl'.length && name.endsWith('.jsonl')
    && !name.startsWith('agent-') && !/\.orphaned-.*\.jsonl$/.test(name);
}

// The folder name is the working directory with every other character turned into "-", so this
// is a guess: a real hyphen comes back as a slash.
function derivedPath(project) {
  return clean(project.replace(/^([A-Za-z])--/, '$1:/').replaceAll('-', '/'));
}

function compare(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

// Newest first. Plain string comparison keeps the order independent of the system locale.
function byRecency(a, b) {
  if (a.mtimeMs !== b.mtimeMs) return a.mtimeMs > b.mtimeMs ? -1 : 1;
  return compare(a.project, b.project) || compare(a.name, b.name);
}

// The projects folder and its entries. Throws when either it or the home cannot be listed.
function readRoot() {
  // The home is checked on its own: on Windows a path through a file can report ENOENT.
  for (const dir of [claudeHome(), projectsDir()]) {
    if (!statSync(dir).isDirectory()) throw new Error('not a directory');
  }
  const root = realpathSync(projectsDir());
  return { root, entries: readdirSync(root, { withFileTypes: true }) };
}

// A link is fine only when it ends at a project folder or a main session inside the root.
function isAcceptedLink(root, path) {
  let target;
  let stat;
  try {
    target = realpathSync(path);
    stat = statSync(target);
  } catch {
    return false;
  }
  if (stat.isDirectory()) return dirname(target) === root;
  return stat.isFile() && dirname(dirname(target)) === root && isSessionName(basename(target));
}

// Metadata of every session file, one level below each project folder. Nothing is opened.
function scanProjects(root, entries) {
  const files = [];
  let skippedProjects = 0;
  let skippedFiles = 0;
  let rejectedLinks = 0;
  for (const entry of entries) {
    if (entry.isSymbolicLink() && !isAcceptedLink(root, join(root, entry.name))) rejectedLinks += 1;
    if (!entry.isDirectory()) continue;
    const dir = join(root, entry.name);
    let names;
    try { names = readdirSync(dir); } catch { skippedProjects += 1; continue; }
    for (const name of names) {
      if (!isSessionName(name)) continue;
      const path = join(dir, name);
      let stat;
      try { stat = lstatSync(path, { bigint: true }); } catch { skippedFiles += 1; continue; }
      if (stat.isSymbolicLink() && !isAcceptedLink(root, path)) rejectedLinks += 1;
      if (!stat.isFile()) continue; // links and special files add no row
      const { dev, ino, size, mtimeMs } = stat;
      files.push({ project: entry.name, name, path, dev, ino, size, mtimeMs });
    }
  }
  return { files, skippedProjects, skippedFiles, rejectedLinks };
}

function toRow(file) {
  return {
    sessionId: clean(file.name.slice(0, -'.jsonl'.length)),
    projectName: null,
    projectPath: derivedPath(file.project),
    derived: true,
    sizeBytes: Number(file.size),
    mtimeMs: Number(file.mtimeMs),
  };
}

const noSessions = (status) => ({
  status, sessions: [], total: 0, skippedProjects: 0, skippedFiles: 0, rejectedLinks: 0,
});

export function listSessions({ limit }) {
  let source;
  try {
    source = readRoot();
  } catch (err) {
    // Only a missing folder means "no sessions"; anything else is a source we could not read.
    return noSessions(err.code === 'ENOENT' ? 'ok' : 'unreadable');
  }
  const { files, ...counts } = scanProjects(source.root, source.entries);
  files.sort(byRecency);
  return {
    status: 'ok',
    sessions: files.slice(0, limit).map(toRow),
    total: files.length,
    ...counts,
  };
}

export const claude = registerSource({
  id: 'claude',
  label: 'Claude Code',
  home: claudeHome,
});
