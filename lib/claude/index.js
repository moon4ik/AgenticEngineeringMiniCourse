// Claude Code adapter. Reads ~/.claude, or whatever CLAUDE_HOME points at.
import { lstatSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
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

// Metadata of every session file, one level below each project folder. Nothing is opened.
function sessionFiles(root) {
  const files = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(root, entry.name);
    for (const name of readdirSync(dir)) {
      if (!isSessionName(name)) continue;
      const path = join(dir, name);
      const stat = lstatSync(path, { bigint: true });
      if (!stat.isFile()) continue; // links and special files add no row
      const { dev, ino, size, mtimeMs } = stat;
      files.push({ project: entry.name, name, path, dev, ino, size, mtimeMs });
    }
  }
  return files;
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

export function listSessions({ limit }) {
  let files = [];
  try {
    files = sessionFiles(projectsDir());
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  files.sort(byRecency);
  return {
    status: 'ok',
    sessions: files.slice(0, limit).map(toRow),
    total: files.length,
    skippedProjects: 0,
    skippedFiles: 0,
    rejectedLinks: 0,
  };
}

export const claude = registerSource({
  id: 'claude',
  label: 'Claude Code',
  home: claudeHome,
});
