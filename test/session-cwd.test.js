import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { constants, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fixtureHome } from './helpers.js';

const { listSessions } = await import('../lib/claude/index.js');

const BASE = 1_700_000_000;
const WINDOW = 65536;
const MARKER = 'SYNTHETIC-CONVERSATION-MARKER';

function tempDir(t) {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'aod-cwd-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function useHome(t, home = tempDir(t)) {
  process.env.CLAUDE_HOME = home;
  // Hooks run first-in, first-out, so every hook restores the same value.
  t.after(() => { process.env.CLAUDE_HOME = fixtureHome; });
  return home;
}

const folder = (cwd) => cwd.replace(/[^A-Za-z0-9]/g, '-');
const record = (cwd, extra = {}) => `${JSON.stringify({ type: 'user', ...extra, cwd })}\n`;

function put(home, project, id, content, mtime = BASE) {
  const file = join(home, 'projects', project, `${id}.jsonl`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  utimesSync(file, mtime, mtime);
  return file;
}

// A readable neighbour: without it "no cwd was used" would also hold for code that reads nothing.
const control = (home) => put(home, folder('/ok/control'), 'control', record('/ok/control'));

function rows(limit = 50) {
  return Object.fromEntries(listSessions({ limit }).sessions.map((s) => [s.sessionId, s]));
}

// Everything printed during the synchronous call `run`, through either stream.
function printedBy(t, run) {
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

function assertControl(all) {
  assert.equal(all.control.projectPath, '/ok/control', 'control: a valid cwd must be used');
  assert.equal(all.control.derived, false);
}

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

// Records every way of getting at file content, by real path, and passes the call on.
function watch(t) {
  const log = { opened: [], bytes: new Map() };
  const byFd = new Map();
  const real = fs.realpathSync.native;
  const name = (path) => { try { return real(path); } catch { return String(path); } };
  const count = (path, n) => log.bytes.set(path, (log.bytes.get(path) ?? 0) + n);
  intercept(t, 'openSync', (open, path, ...rest) => {
    const resolved = name(path);
    const fd = open(path, ...rest);
    log.opened.push(resolved);
    byFd.set(fd, resolved);
    return fd;
  });
  for (const method of ['readSync', 'readvSync']) {
    intercept(t, method, (read, fd, ...rest) => {
      const n = read(fd, ...rest);
      count(byFd.get(fd), n);
      return n;
    });
  }
  intercept(t, 'readFileSync', (readFile, path, ...rest) => {
    const resolved = typeof path === 'number' ? byFd.get(path) : name(path);
    const data = readFile(path, ...rest);
    log.opened.push(resolved);
    count(resolved, data.length);
    return data;
  });
  for (const method of ['createReadStream', 'open', 'readFile']) {
    intercept(t, method, (call, path, ...rest) => {
      log.opened.push(name(path));
      return call(path, ...rest);
    });
  }
  return log;
}

// Runs `swap` right before the app opens `file`, as if it changed after the listing.
function beforeOpen(t, file, swap) {
  let done = false;
  intercept(t, 'openSync', (open, path, ...rest) => {
    if (path === file && !done) {
      done = true;
      swap();
    }
    return open(path, ...rest);
  });
}

// The derived path can spell the same as the cwd, so `derived` is what tells them apart.
function assertUsed(row, cwd) {
  assert.deepEqual([row.projectPath, row.derived], [cwd, false], row.sessionId);
}

function assertDerived(row, project) {
  assert.equal(row.derived, true, `${row.sessionId} must stay derived`);
  assert.equal(row.projectName, null);
  assert.equal(row.projectPath, project.replaceAll('-', '/'));
}

test('fixture rows take name and path from cwd', (t) => {
  useHome(t, fixtureHome);
  const all = listSessions({ limit: 50 }).sessions;
  assert.equal(all.length, 6);
  assert.ok(all.every((s) => !s.derived && s.projectName));
  assert.ok(all.some((s) => s.projectName === 'checkout-api' && s.projectPath === '/Users/demo/sources/checkout-api'));
});

test('project name comes from the last non-empty cwd segment', (t) => {
  const home = useHome(t);
  const cases = { posix: ['/a/my-api', 'my-api'], windows: ['C:\\b\\shop', 'shop'], trailing: ['/c/d.e/', 'd.e'], rootOnly: ['/', null] };
  for (const [id, [cwd]] of Object.entries(cases)) put(home, folder(cwd), id, record(cwd));
  const all = rows();
  for (const [id, [cwd, name]] of Object.entries(cases)) {
    assert.deepEqual([all[id].projectPath, all[id].projectName, all[id].derived], [cwd, name, false], id);
  }
});

test('empty file yields a derived row', (t) => {
  const home = useHome(t);
  put(home, '-x-y', 'a', '');
  assertDerived(rows().a, '-x-y');
});

test('corrupt file yields a derived row', (t) => {
  const home = useHome(t);
  put(home, '-x-y', 'a', `{broken ${MARKER}\n\u0000\u0001\nnull\n[1]\n"text"\n`);
  const { result: all, printed } = printedBy(t, rows);
  assertDerived(all.a, '-x-y');
  assert.ok(!JSON.stringify(all).includes(MARKER));
  assert.equal(printed, '');
});

test('corrupt file still uses cwd from a complete record', (t) => {
  const home = useHome(t);
  put(home, '-x-y', 'a', `{broken\nnull\n\n${record('/x/y')}`);
  assertUsed(rows().a, '/x/y');
});

test('file whose content cannot be opened stays listed', (t) => {
  const home = useHome(t);
  const file = put(home, '-x-y', 'a', record('/x/y'));
  control(home);
  intercept(t, 'openSync', (open, path, ...rest) => {
    if (path === file) throw Object.assign(new Error('denied'), { code: 'EACCES' });
    return open(path, ...rest);
  });
  const result = listSessions({ limit: 50 });
  assert.equal(result.skippedFiles, 0);
  const all = rows();
  assertDerived(all.a, '-x-y');
  assertControl(all);
});

test('cwd with unsafe characters is not used', (t) => {
  const home = useHome(t);
  put(home, folder('/x/a\u0007b'), 'control-char', record('/x/a\u0007b'));
  put(home, folder('/x/c\u202Ed'), 'direction', record('/x/c\u202Ed'));
  control(home);
  const all = rows();
  assertControl(all);
  assertDerived(all['control-char'], folder('/x/a\u0007b'));
  assertDerived(all.direction, folder('/x/c\u202Ed'));
});

test('foreign or nested cwd is ignored', (t) => {
  const home = useHome(t);
  put(home, '-x-foreign', 'foreign', record(`/elsewhere/${MARKER}`, { message: { content: MARKER } }));
  put(home, '-x-nested', 'nested', `${JSON.stringify({ message: { cwd: '/x/nested', content: MARKER } })}\n`);
  put(home, '-x-number', 'number', `${JSON.stringify({ cwd: 7 })}\n`);
  put(home, '-x-later', 'later', `${record('/elsewhere')}${record('/x/later')}${record('/x-later')}`);
  control(home);
  const { result: all, printed } = printedBy(t, rows);
  assertControl(all);
  for (const id of ['foreign', 'nested', 'number']) assertDerived(all[id], `-x-${id}`);
  assertUsed(all.later, '/x/later'); // the first matching record wins
  assert.ok(!JSON.stringify(all).includes(MARKER));
  assert.equal(printed, '');
});

test('unparseable record with cwd is ignored', (t) => {
  const home = useHome(t);
  put(home, '-x-y', 'a', `{"cwd":"/x/y","message":"${MARKER}\n`);
  control(home);
  const { result: all, printed } = printedBy(t, rows);
  assertControl(all);
  assertDerived(all.a, '-x-y');
  assert.ok(!JSON.stringify(all).includes(MARKER));
  assert.equal(printed, '');
});

// A filler record sized so that the newline after the cwd record is byte number `end`.
function endingAt(cwd, end) {
  const last = record(cwd);
  const filler = `{"f":"${'x'.repeat(end - last.length - '{"f":""}\n'.length)}"}\n`;
  return filler + last;
}

test('record crossing the read window is ignored', (t) => {
  const home = useHome(t);
  put(home, '-x-inside', 'inside', `${endingAt('/x/inside', WINDOW)}{}\n`);
  put(home, '-x-across', 'across', `${endingAt('/x/across', WINDOW + 1)}{}\n`);
  const all = rows();
  assertUsed(all.inside, '/x/inside');
  assertDerived(all.across, '-x-across');
});

test('last record without newline counts only at end of file', (t) => {
  const home = useHome(t);
  put(home, '-x-short', 'short', record('/x/short').trimEnd());
  put(home, '-x-exact', 'exact', endingAt('/x/exact', WINDOW + 1).trimEnd());
  // Inside the window this looks like a whole record, but its line goes on beyond it.
  put(home, '-x-cut', 'cut', `${record('/x/cut').trimEnd()}${' '.repeat(WINDOW)}\n`);
  const all = rows();
  assertUsed(all.short, '/x/short');
  assertUsed(all.exact, '/x/exact');
  assertDerived(all.cut, '-x-cut');
});

test('cwd length and long folder prefix limits', (t) => {
  const home = useHome(t);
  const sized = (head, length) => head + 'a'.repeat(length - head.length);
  const atLimit = sized('/long/', 4096);
  const over = sized('/over/', 4097);
  const emoji = `/e/${'\u{1F600}'}`; // two UTF-16 units, so two hyphens
  put(home, folder(atLimit).slice(0, 200), 'limit', record(atLimit));
  put(home, folder(over).slice(0, 200), 'over', record(over));
  put(home, `${folder(sized('/p/', 300)).slice(0, 200)}-1a2b`, 'prefix', record(sized('/p/', 300)));
  put(home, `-q-${'a'.repeat(196)}b-1a2b`, 'other', record(sized('/q/', 300)));
  put(home, '-e---', 'emoji', record(emoji));
  const all = rows();
  assert.equal(all.limit.projectPath, atLimit);
  assert.equal(all.over.derived, true);
  assert.equal(all.prefix.derived, false);
  assert.equal(all.other.derived, true);
  assert.equal(all.emoji.projectPath, emoji);
});

test('no more than the window is read from shown files only', (t) => {
  const home = useHome(t);
  const elsewhere = tempDir(t); // a real folder that a cwd value points at
  writeFileSync(join(elsewhere, 'secret.txt'), MARKER);
  const large = record(elsewhere) + `{"f":"${'x'.repeat(3 * WINDOW)}"}\n`;
  const project = folder(elsewhere).slice(0, 200);
  const shown = put(home, project, 'shown', large, BASE + 10);
  put(home, project, 'hidden', large);
  put(home, project, 'agent-a', large, BASE + 20);
  put(home, join(project, 'shown', 'subagents'), 'agent-b', large, BASE + 20);
  const log = watch(t);
  assert.equal(rows(1).shown.projectPath, elsewhere);
  assert.deepEqual(log.opened, [shown]);
  assert.ok(log.bytes.get(shown) > 0 && log.bytes.get(shown) <= WINDOW, `read ${log.bytes.get(shown)} bytes`);
  assert.deepEqual([...log.bytes.keys()], [shown]);
});

test('a failing close does not break the list', (t) => {
  const home = useHome(t);
  put(home, '-x-y', 'a', record('/x/y'));
  intercept(t, 'closeSync', (close, fd) => {
    close(fd);
    throw Object.assign(new Error('io'), { code: 'EIO' });
  });
  assertUsed(rows().a, '/x/y'); // the content was already read
});

test('every opened session file is closed', (t) => {
  const home = useHome(t);
  put(home, '-x-y', 'read', record('/x/y'), BASE + 1);
  const swapped = put(home, '-x-y', 'swapped', record('/x/y'));
  const other = join(home, 'replacement');
  writeFileSync(other, record('/x/y'));
  const open = new Set();
  let opens = 0;
  intercept(t, 'openSync', (openFile, ...args) => {
    const fd = openFile(...args);
    open.add(fd);
    opens += 1;
    return fd;
  });
  intercept(t, 'closeSync', (close, fd) => {
    open.delete(fd);
    return close(fd);
  });
  beforeOpen(t, swapped, () => renameSync(other, swapped)); // takes the "cannot be trusted" return
  assertDerived(rows().swapped, '-x-y');
  assert.equal(opens, 2);
  assert.equal(open.size, 0);
});

test('link targets are never opened', (t) => {
  const home = useHome(t);
  const outside = tempDir(t);
  const projects = join(home, 'projects');
  const main = put(home, '-x-one', 'a', record('/x/one'));
  const nested = put(home, join('-x-one', 'a', 'subagents'), 'agent-x', record('/x/one'));
  const external = put(outside, '-x-one', 'x', record('/x/one'));
  try {
    symlinkSync(main, join(projects, '-x-one', 'same.jsonl'));
    symlinkSync(external, join(projects, '-x-one', 'out.jsonl'));
    symlinkSync(nested, join(projects, '-x-one', 'nested.jsonl'));
    symlinkSync(join(outside, 'projects'), join(projects, 'elsewhere'), 'junction');
  } catch {
    return t.skip('this system does not allow creating symbolic links');
  }
  const log = watch(t);
  assertUsed(rows().a, '/x/one');
  assert.deepEqual(log.opened, [main]);
});

test('file swapped for a link after listing is not read', (t) => {
  const home = useHome(t);
  const external = put(tempDir(t), '-x-y', 'x', record('/x/y'));
  const file = put(home, '-x-y', 'a', record('/x/y'));
  control(home);
  const probe = join(home, 'probe');
  try {
    symlinkSync(external, probe);
  } catch {
    return t.skip('this system does not allow creating symbolic links');
  }
  const log = watch(t);
  beforeOpen(t, file, () => {
    rmSync(file);
    symlinkSync(external, file);
  });
  const all = rows();
  assertControl(all);
  assertDerived(all.a, '-x-y');
  assert.equal(log.bytes.has(external), false, 'nothing may be read from the link target');
});

test('file swapped for another file after listing is not read', (t) => {
  const home = useHome(t);
  const file = put(home, '-x-y', 'a', record('/x/y'));
  const other = join(home, 'replacement');
  writeFileSync(other, record('/x/y'));
  control(home);
  const log = watch(t);
  beforeOpen(t, file, () => renameSync(other, file));
  const all = rows();
  assertControl(all);
  assertDerived(all.a, '-x-y');
  assert.equal(log.bytes.has(file), false);
});

test('file moved outside the projects folder after listing is not read', (t) => {
  const home = useHome(t);
  const outside = join(tempDir(t), 'moved');
  const file = put(home, '-x-y', 'a', record('/x/y'));
  control(home);
  const probe = join(home, 'probe');
  try {
    symlinkSync(home, probe, 'junction');
  } catch {
    return t.skip('this system does not allow creating symbolic links');
  }
  const log = watch(t);
  beforeOpen(t, file, () => {
    renameSync(dirname(file), outside); // the same inode, now reachable only through a link
    symlinkSync(outside, dirname(file), 'junction');
  });
  const all = rows();
  assertControl(all);
  assertDerived(all.a, '-x-y');
  assert.deepEqual([...log.bytes.keys()].filter((path) => path.startsWith(outside + sep)), []);
});

test('file swapped for a special file does not hang', { timeout: 5000 }, async (t) => {
  if (process.platform === 'win32') return t.skip('Windows has no socket files');
  const home = useHome(t);
  const file = put(home, '-x-y', 'a', record('/x/y'));
  control(home);
  const socket = join(home, 's');
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(socket, resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const flags = [];
  intercept(t, 'openSync', (open, path, flag, ...rest) => {
    flags.push(flag);
    return open(path, flag, ...rest);
  });
  beforeOpen(t, file, () => renameSync(socket, file));
  const all = rows();
  assertControl(all);
  assertDerived(all.a, '-x-y');
  assert.ok(flags.length > 0);
  for (const flag of flags) {
    for (const wanted of [constants.O_NONBLOCK, constants.O_NOFOLLOW]) {
      if (wanted !== undefined) assert.equal(flag & wanted, wanted);
    }
  }
});
