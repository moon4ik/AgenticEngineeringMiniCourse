// Claude Code adapter. Reads ~/.claude, or whatever CLAUDE_HOME points at.
import {
  closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readSync, realpathSync, statSync,
} from 'node:fs';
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

const HEAD_BYTES = 65536;
// Reused for every file: reads are synchronous and only the bytes just read are decoded.
const headBuffer = Buffer.allocUnsafe(HEAD_BYTES);
const MAX_CWD = 4096;
const SLUG_PREFIX = 200;
// Never follow a link or wait on a pipe; Windows has neither flag.
const OPEN_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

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

// Spelled as stored on disk. The plain realpathSync keeps the case it was given, so on a
// case-insensitive file system one folder could look like two.
const realPath = (path) => realpathSync.native(path);

// The projects folder and its entries. Throws when either it or the home cannot be listed.
function readRoot() {
  // The home is checked on its own: on Windows a path through a file can report ENOENT.
  for (const dir of [claudeHome(), projectsDir()]) {
    if (!statSync(dir).isDirectory()) throw new Error('not a directory');
  }
  const root = realPath(projectsDir());
  return { root, entries: readdirSync(root, { withFileTypes: true }) };
}

// A link is fine only when it ends at a project folder or a main session inside the root.
function isAcceptedLink(root, path) {
  let target;
  let stat;
  try {
    target = realPath(path);
    stat = statSync(target);
  } catch {
    return false;
  }
  if (stat.isDirectory()) return dirname(target) === root;
  return stat.isFile() && dirname(dirname(target)) === root && isSessionName(basename(target));
}

// Metadata of every session file, one level below each project folder. Nothing is opened here.
function scanProjects(root, entries) {
  const files = [];
  let skippedProjects = 0;
  let skippedFiles = 0;
  let rejectedLinks = 0;
  for (const entry of entries) {
    if (entry.isSymbolicLink() && !isAcceptedLink(root, join(root, entry.name))) rejectedLinks += 1;
    if (!entry.isDirectory()) continue;
    const dir = join(root, entry.name);
    let children;
    try {
      children = readdirSync(dir, { withFileTypes: true });
    } catch {
      skippedProjects += 1;
      continue;
    }
    for (const child of children) {
      const { name } = child;
      if (!isSessionName(name)) continue;
      const path = join(dir, name);
      let stat;
      try {
        stat = lstatSync(path, { bigint: true });
      } catch { /* handled below */ }
      // Without metadata the listing still tells a file from a link or a folder.
      if ((stat ?? child).isSymbolicLink() && !isAcceptedLink(root, path)) rejectedLinks += 1;
      if (!stat) {
        if (child.isFile()) skippedFiles += 1;
        continue;
      }
      if (!stat.isFile()) continue; // links and special files add no row
      const { dev, ino, size, mtimeMs } = stat;
      files.push({ project: entry.name, name, path, dev, ino, size, mtimeMs });
    }
  }
  return { files, skippedProjects, skippedFiles, rejectedLinks };
}

const isSameFile = (a, b) => a.dev === b.dev && a.ino === b.ino;

// A failed close must not take the whole list down; what was read stays valid.
function closeQuietly(fd) {
  try {
    closeSync(fd);
  } catch { /* nothing to report and nothing to retry */ }
}

// The first bytes of a listed session file, or null when it cannot be trusted or read. The file
// may have changed since the listing, so the open descriptor is checked before anything is read.
function readHead(root, file) {
  let fd;
  try {
    fd = openSync(file.path, OPEN_FLAGS);
    const stat = fstatSync(fd, { bigint: true });
    if (!stat.isFile() || !isSameFile(stat, file)) return null;
    const real = realPath(file.path);
    if (dirname(dirname(real)) !== root || !isSameFile(statSync(real, { bigint: true }), file)) return null;
    let length = 0;
    let read;
    do {
      read = readSync(fd, headBuffer, length, HEAD_BYTES - length, null);
      length += read;
    } while (read > 0 && length < HEAD_BYTES);
    const complete = length < HEAD_BYTES || stat.size <= BigInt(HEAD_BYTES);
    return { text: headBuffer.toString('utf8', 0, length), complete };
  } catch {
    return null; // the error text could quote the file, so it goes nowhere
  } finally {
    if (fd !== undefined) closeQuietly(fd);
  }
}

// A cwd is believed only when it encodes back to the name of the folder holding the file.
function belongsTo(cwd, project) {
  if (typeof cwd !== 'string' || cwd.length > MAX_CWD || cwd.search(UNSAFE) !== -1) return false;
  const slug = cwd.replace(/[^A-Za-z0-9]/g, '-'); // one hyphen per UTF-16 unit
  return slug.length > SLUG_PREFIX ? project.startsWith(slug.slice(0, SLUG_PREFIX)) : project === slug;
}

function findCwd(root, file) {
  const head = readHead(root, file);
  if (!head) return null;
  const lines = head.text.split('\n');
  if (!head.complete) lines.pop(); // cut by the read window
  for (const line of lines) {
    let cwd;
    try { cwd = JSON.parse(line)?.cwd; } catch { continue; }
    if (belongsTo(cwd, file.project)) return cwd;
  }
  return null;
}

function toRow(root, file) {
  const cwd = findCwd(root, file);
  return {
    sessionId: clean(file.name.slice(0, -'.jsonl'.length)),
    projectName: cwd?.split(/[/\\]/).filter(Boolean).at(-1) ?? null,
    projectPath: cwd ?? derivedPath(file.project),
    derived: cwd === null,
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
    sessions: files.slice(0, limit).map((file) => toRow(source.root, file)),
    total: files.length,
    ...counts,
  };
}

export const claude = registerSource({
  id: 'claude',
  label: 'Claude Code',
  home: claudeHome,
});
