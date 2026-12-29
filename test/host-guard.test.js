import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { spawnSync } from 'node:child_process';
import express from 'express';
import { startServer, fixtureHome, repoRoot } from './helpers.js';

// Loaded dynamically so that a missing export fails its own test, not the whole file.
const { isLocalHost, errorHandler } = await import('../server.js');

const srv = await startServer();
after(() => srv.close());
const port = Number(new URL(srv.base).port);

const ROUTES = ['/', '/api/health', '/style.css'];

// A raw socket is the only way to send any Host, or none at all, on either protocol version.
function raw(path, { host, version = '1.1' }) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1');
    let data = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => { data += chunk; });
    socket.on('error', reject);
    socket.on('end', () => {
      const split = data.indexOf('\r\n\r\n');
      resolve({ status: Number(data.split(' ')[1]), head: data.slice(0, split), body: data.slice(split + 4) });
    });
    const hostLine = host === undefined ? '' : `Host: ${host}\r\n`;
    socket.write(`GET ${path} HTTP/${version}\r\n${hostLine}Connection: close\r\n\r\n`);
  });
}

function request(options) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', agent: false, ...options }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('error', () => {});
      res.on('close', () => resolve({ status: res.statusCode, headers: res.headers, body, complete: res.complete }));
    });
    // The connection may be dropped before the headers arrive.
    req.on('error', (err) => (err.code === 'ECONNRESET' ? resolve({ body: '', complete: false }) : reject(err)));
    req.end();
  });
}

// Anything Express would print on its own goes through console.error on a later tick.
const nextTick = () => new Promise((resolve) => setImmediate(resolve));

test('foreign or missing host is refused on every route', async () => {
  const foreign = [
    'evil.example',
    'localhost.example.com',
    '127.0.0.1.example.com',
    `192.168.0.10:${port}`,
    '',
  ];
  for (const path of ROUTES) {
    for (const host of foreign) {
      const res = await raw(path, { host });
      assert.equal(res.status, 403, `${path} with Host "${host}"`);
      assert.equal(res.body, 'Forbidden');
      assert.match(res.head, /content-type: text\/plain; charset=utf-8/i);
    }
    const old = await raw(path, { version: '1.0' });
    assert.equal(old.status, 403, `${path} over HTTP/1.0 without Host`);
    assert.equal(old.body, 'Forbidden');

    // Node itself answers this one before the app is reached.
    const bare = await raw(path, {});
    assert.equal(bare.status, 400, `${path} over HTTP/1.1 without Host`);
    assert.ok(!bare.body.includes(fixtureHome));
  }
});

test('local names with or without port are served', async () => {
  for (const path of ROUTES) {
    for (const name of ['127.0.0.1', 'localhost', 'LOCALHOST']) {
      for (const host of [name, `${name}:${port}`]) {
        const res = await raw(path, { host });
        assert.equal(res.status, 200, `${path} with Host "${host}"`);
      }
    }
  }
});

test('local host pattern accepts only the two names', () => {
  assert.equal(typeof isLocalHost, 'function', 'server.js must export isLocalHost');
  for (const host of ['127.0.0.1', 'localhost', 'LocalHost', '127.0.0.1:4180', 'localhost:1']) {
    assert.equal(isLocalHost(host), true, host);
  }
  const refused = [
    'evil.example', 'localhost.example.com', '127.0.0.1.example.com', 'example.localhost',
    '127.0.0.2', '127x0x0x1', '[::1]', 'localhost.', 'localhost:', 'localhost:abc', '', undefined,
  ];
  for (const host of refused) {
    assert.equal(isLocalHost(host), false, String(host));
  }
});

test('request errors reveal no details', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const cases = [
    { headers: { 'If-Match': '"no-such-tag"' }, status: 412, body: 'Precondition Failed' },
    { headers: { Range: 'bytes=999999999-' }, status: 416, body: 'Range Not Satisfiable' },
  ];
  for (const { headers, status, body } of cases) {
    const res = await request({ port, path: '/style.css', headers });
    await nextTick();
    assert.equal(res.status, status);
    assert.equal(res.headers['content-type'], 'text/plain; charset=utf-8');
    assert.equal(res.body, body);
  }
  assert.equal(logged.mock.callCount(), 0);
});

test('unexpected error reveals no details', async (t) => {
  assert.equal(typeof errorHandler, 'function', 'server.js must export errorHandler');
  const logged = t.mock.method(console, 'error', () => {});

  const probe = express();
  probe.get('/boom', () => { throw new Error('secret-before'); });
  probe.get('/partial', (req, res, next) => {
    res.write('partial');
    next(new Error('secret-after'));
  });
  probe.use(errorHandler);
  const server = await new Promise((resolve) => {
    const s = probe.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const probePort = server.address().port;

  const before = await request({ port: probePort, path: '/boom' });
  assert.equal(before.status, 500);
  assert.equal(before.headers['content-type'], 'text/plain; charset=utf-8');
  assert.equal(before.body, 'Internal error');

  const partial = await request({ port: probePort, path: '/partial' });
  assert.equal(partial.complete, false, 'the connection must be closed');
  assert.ok(!partial.body.includes('secret'));

  await nextTick();
  assert.equal(logged.mock.callCount(), 0);
});

test('skeleton tests pass unchanged', () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // otherwise the child reports to this runner instead of stdout
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'test/skeleton.test.js'], {
    cwd: repoRoot,
    env,
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stdout);
  assert.match(run.stdout, /^# pass 3$/m);
});

test('a busy port is reported as a failure', async (t) => {
  const busy = await new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise((resolve) => busy.close(resolve)));

  const run = spawnSync(process.execPath, ['server.js'], {
    cwd: repoRoot,
    env: { ...process.env, CLAUDE_HOME: fixtureHome, PORT: String(busy.address().port) },
    encoding: 'utf8',
    timeout: 10_000,
  });
  assert.equal(run.status, 1, run.stderr);
  assert.match(run.stderr, /cannot listen on 127\.0\.0\.1/);
  assert.equal(run.stdout, '');
});
