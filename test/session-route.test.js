import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs, {
  constants, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync,
  rmSync, symlinkSync, utimesSync, writeFileSync,
} from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import { fixtureHome, repoRoot, startServer } from './helpers.js';
import { countOccurrences, sessionFiles } from './oracle.js';

const srv = await startServer();
after(() => srv.close());

const BASE = 1_700_000_000;
const WARNING = 'The limit value was not applied.';
const EMPTY = 'No Claude Code sessions found.';
const UNREADABLE = 'Could not read the Claude Code projects folder.';

function tempDir(t) {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'aod-route-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function useHome(t, home = tempDir(t)) {
  process.env.CLAUDE_HOME = home;
  // Hooks run first-in, first-out, so every hook restores the same value.
  t.after(() => { process.env.CLAUDE_HOME = fixtureHome; });
  return home;
}

function put(home, path, content = '', mtime = BASE) {
  const file = join(home, 'projects', path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  utimesSync(file, mtime, mtime);
  return file;
}

const many = (home, n) => {
  for (let i = 1; i <= n; i++) put(home, `-p/s${i}.jsonl`, '', BASE + i);
};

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

const page = async (query = '') => {
  const res = await srv.get(`/${query}`);
  assert.equal(res.status, 200);
  return res.text();
};
const listed = (html) => [...html.matchAll(/data-label="Session" title="([^"]*)"/g)].map((m) => m[1]);

test('default list shows all six fixture sessions newest first', async (t) => {
  useHome(t, fixtureHome);
  const expected = sessionFiles(join(fixtureHome, 'projects'), { exactDepth: 2 })
    .sort((a, b) => lstatSync(b).mtimeMs - lstatSync(a).mtimeMs)
    .map((f) => basename(f, '.jsonl'));
  const html = await page();
  assert.equal(expected.length, 6);
  assert.deepEqual(listed(html), expected);
  assert.ok(html.includes('<span class="project-name">checkout-api</span><span class="project-path">/Users/demo/sources/checkout-api</span>'));
  assert.equal(countOccurrences(html, 'class="project-name"'), 6);
  assert.ok(!html.includes('derived path'));
  assert.ok(!html.includes('No slice is wired up yet.'));
});

test('repeated spaces in cwd are shown as written', async (t) => {
  const cwd = '/Users/demo/my  app';
  put(useHome(t), '-Users-demo-my--app/spaced.jsonl', `${JSON.stringify({ cwd })}\n`);
  const html = await page();
  assert.ok(html.includes(`<span class="project-name">my  app</span><span class="project-path">${cwd}</span>`));

  // No browser in the gate: check what the served stylesheet tells one to do with the spaces.
  const css = (await (await srv.get('/style.css')).text()).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const part of ['.project-name', '.project-path']) {
    const declared = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, selectors]) => selectors.split(',').some((s) => s.trim() === `.project.stacked ${part}`))
      .flatMap(([, , body]) => [...body.matchAll(/(?:^|;)\s*white-space:\s*([^;]+)/g)].map((m) => m[1].trim()));
    assert.match(declared.at(-1) ?? '', /^(pre-wrap|break-spaces)$/, `${part} must keep repeated spaces`);
  }
});

test('limit keeps only the newest rows and reports shown of total', async (t) => {
  many(useHome(t), 6);
  const html = await page('?limit=3');
  assert.deepEqual(listed(html), ['s6', 's5', 's4']);
  assert.ok(html.includes('Showing 3 of 6 sessions'));
});

test('limit at or above total shows no truncation message', async (t) => {
  many(useHome(t), 6);
  for (const limit of [6, 7]) {
    const html = await page(`?limit=${limit}`);
    assert.equal(listed(html).length, 6);
    assert.ok(!html.includes('Showing'));
  }
});

test('skipped files are not part of the total', async (t) => {
  const home = useHome(t);
  many(home, 6);
  const gone = put(home, '-p/gone.jsonl');
  intercept(t, 'lstatSync', (lstat, path, options) => {
    if (path === gone) rmSync(gone, { force: true });
    return lstat(path, options);
  });
  const html = await page('?limit=3');
  assert.ok(html.includes('Showing 3 of 6 sessions'));
  assert.ok(html.includes('Skipped session files that could not be read: 1'));
});

const MALFORMED = ['limit=', 'limit', 'limit=0', 'limit=1001', 'limit=-1', 'limit=%2B5', 'limit=10.0', 'limit=1e2', 'limit=%20', 'limit=5%20', 'limit=3&limit=3'];

test('malformed limit values are rejected', async (t) => {
  many(useHome(t), 6);
  for (const query of MALFORMED) {
    const html = await page(`?${query}`);
    assert.ok(html.includes(WARNING), query);
    assert.equal(listed(html).length, 6, query);
  }
});

test('boundary and zero-padded limits are accepted', async (t) => {
  many(useHome(t), 8);
  for (const [value, rows] of [['1', 1], ['007', 7], ['1000', 8]]) {
    const html = await page(`?limit=${value}`);
    assert.equal(listed(html).length, rows, value);
    assert.ok(!html.includes(WARNING), value);
  }
});

test('invalid limit falls back to fifty with a warning', async (t) => {
  many(useHome(t), 51);
  for (const query of ['?limit=9999', '?limit=3&limit=4']) {
    const html = await page(query);
    assert.equal(listed(html).length, 50);
    assert.ok(html.includes(`${WARNING} Use a whole number from 1 to 1000. The default of 50 is in effect.`));
    assert.ok(!html.includes('9999'), 'the rejected value is not repeated');
  }
  for (const query of ['', '?Limit=3', '?limit[]=3']) {
    const html = await page(query);
    assert.equal(listed(html).length, 50, query);
    assert.ok(!html.includes(WARNING), query);
  }
});

test('file in place of projects or home is unreadable', async (t) => {
  const home = tempDir(t);
  writeFileSync(join(home, 'projects'), '');
  const file = join(tempDir(t), 'home');
  writeFileSync(file, '');
  for (const source of [home, file]) {
    useHome(t, source);
    for (const query of ['', '?limit=0']) {
      const html = await page(query);
      assert.ok(html.includes(UNREADABLE));
      assert.ok(!html.includes(EMPTY));
      assert.equal(html.includes(WARNING), query !== '');
    }
  }
});

test('symlinked agent home lists the same sessions', async (t) => {
  const real = tempDir(t);
  put(real, '-p/a.jsonl');
  const home = join(tempDir(t), 'home');
  try {
    symlinkSync(real, home, 'junction');
  } catch {
    return t.skip('this system does not allow creating symbolic links');
  }
  useHome(t, home);
  const html = await page();
  assert.deepEqual(listed(html), ['a']);
  assert.ok(html.includes(`Reading ${home}</p>`), 'the configured path, not the link target');
});

test('markup in folder, file and cwd stays text end to end', async (t) => {
  const home = useHome(t);
  const cwd = '/x/<b>&"q"';
  put(home, `${cwd.replace(/[^A-Za-z0-9]/g, '-')}/a.jsonl`, `${JSON.stringify({ cwd })}\n`);
  const named = process.platform !== 'win32'; // Windows forbids < and " in names
  if (named) put(home, '-<i>&"/<u>&".jsonl');
  const html = await page();
  for (const tag of ['<b>', '<i>', '<u>']) assert.ok(!html.includes(tag), tag);
  assert.ok(html.includes('<span class="project-path">/x/&lt;b&gt;&amp;&quot;q&quot;</span>'));
  if (!named) return t.diagnostic('folder and file names with markup were skipped on Windows');
  assert.ok(html.includes('title="&lt;u&gt;&amp;&quot;"'));
  assert.ok(html.includes('/&lt;i&gt;&amp;&quot;'));
});

test('page keeps policy, reading line and static assets', async (t) => {
  const policy = "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:";
  const home = tempDir(t);
  const broken = tempDir(t);
  writeFileSync(join(broken, 'projects'), '');
  const withList = tempDir(t);
  put(withList, '-p/a.jsonl');
  for (const [source, marker] of [[withList, '<table>'], [home, EMPTY], [broken, UNREADABLE]]) {
    useHome(t, source);
    const html = await page();
    assert.ok(html.includes(marker), marker);
    assert.ok(html.includes(`content="${policy}"`));
    assert.ok(html.includes(`<p class="sub">Reading ${source}</p>`));
    assert.ok(!/ style=|<style|<script>|\son[a-z]+=/.test(html), 'no inline styles or scripts');
  }
  for (const path of ['/style.css', '/theme.js']) assert.equal((await srv.get(path)).status, 200);
});

const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
});

const connects = (host, port) => new Promise((resolve) => {
  const socket = net.connect({ host, port });
  const done = (result) => { socket.destroy(); resolve(result); };
  socket.setTimeout(2000, () => done(false));
  socket.on('connect', () => done(true));
  socket.on('error', () => done(false));
});

test('started app accepts loopback only', { timeout: 20000 }, async (t) => {
  const home = tempDir(t);
  put(home, '-p/e2e.jsonl');
  const port = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: repoRoot,
    env: { ...process.env, CLAUDE_HOME: home, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    child.once('exit', resolve);
    child.kill();
  }));
  await new Promise((resolve, reject) => {
    child.once('exit', (code) => reject(new Error(`server exited with ${code}`)));
    child.stdout.on('data', (chunk) => { if (String(chunk).includes('agent-ops on')) resolve(); });
  });
  const res = await fetch(`http://127.0.0.1:${port}/`);
  assert.deepEqual(listed(await res.text()), ['e2e']);

  const outer = Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal);
  if (!outer) return t.diagnostic('no non-loopback address on this machine; that half was skipped');
  assert.equal(await connects(outer.address, port), false, 'must not listen beyond loopback');
});

// A source with every branch: valid, corrupt, service and nested files, plus links where allowed.
function busyHome(t) {
  const home = tempDir(t);
  const outside = tempDir(t);
  put(home, '-x-y/a.jsonl', `${JSON.stringify({ cwd: '/x/y' })}\n`, BASE + 1);
  put(home, '-x-y/broken.jsonl', '{oops\n', BASE + 2);
  put(home, '-x-y/agent-b.jsonl');
  put(home, '-x-y/a/subagents/agent-c.jsonl');
  writeFileSync(join(outside, 'x.jsonl'), '');
  try {
    symlinkSync(join(outside, 'x.jsonl'), join(home, 'projects', '-x-y', 'out.jsonl'));
  } catch {
    t.diagnostic('symbolic links are not available here');
  }
  return home;
}

function snapshot(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    const st = lstatSync(path, { bigint: true });
    const entry = { path, mode: st.mode, size: st.size, mtime: st.mtimeNs };
    if (st.isSymbolicLink()) entry.target = readlinkSync(path);
    if (st.isFile()) entry.hash = createHash('sha256').update(readFileSync(path)).digest('hex');
    out.push(entry);
    if (st.isDirectory()) snapshot(path, out);
  }
  return out;
}

const QUERIES = ['', '?limit=1', '?limit=1000', '?limit=0', '?limit=a', '?limit=2&limit=3'];

async function everyRequest() {
  for (const query of QUERIES) await page(query);
  await srv.get('/api/health');
}

test('source tree is identical after every kind of request', async (t) => {
  const home = useHome(t, busyHome(t));
  const before = snapshot(home);
  assert.deepEqual(listed(await page()), ['broken', 'a'], 'control: the source is really read');
  await everyRequest();
  assert.deepEqual(snapshot(home), before);
});

test('source is only ever opened for reading', async (t) => {
  const home = useHome(t, busyHome(t));
  const inside = (path) => typeof path === 'string' && (path === home || path.startsWith(home + sep));
  const opens = [];
  const changes = [];
  intercept(t, 'openSync', (open, path, flags, ...rest) => {
    if (inside(path)) opens.push(flags);
    return open(path, flags, ...rest);
  });
  for (const method of [
    'writeFileSync', 'appendFileSync', 'mkdirSync', 'rmSync', 'rmdirSync', 'unlinkSync', 'renameSync',
    'copyFileSync', 'truncateSync', 'utimesSync', 'lutimesSync', 'chmodSync', 'chownSync', 'symlinkSync', 'linkSync',
  ]) {
    intercept(t, method, (call, ...args) => {
      if (args.some(inside)) changes.push(method);
      return call(...args);
    });
  }
  await everyRequest();
  intercept(t, 'writeSync', (write, ...args) => { changes.push('writeSync'); return write(...args); });
  await page();
  const writing = constants.O_WRONLY | constants.O_RDWR | constants.O_CREAT | constants.O_TRUNC | constants.O_APPEND;
  assert.ok(opens.length > 0, 'control: an allowed open was seen');
  for (const flags of opens) assert.equal(typeof flags === 'number' ? flags & writing : flags, typeof flags === 'number' ? 0 : 'r');
  assert.deepEqual(changes, []);
});
