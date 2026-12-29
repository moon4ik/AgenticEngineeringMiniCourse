import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countOccurrences } from './oracle.js';

// A missing module or export fails each test with a clear message, not the whole file.
const view = await import('../views/session-index.js').catch(() => ({}));

function render(model) {
  assert.equal(typeof view.renderSessionIndex, 'function', 'views/session-index.js must export renderSessionIndex');
  return view.renderSessionIndex(model);
}

const row = (extra = {}) => ({
  sessionId: 'my-session',
  projectName: 'checkout-api',
  projectPath: '/Users/demo/sources/checkout-api',
  derived: false,
  sizeBytes: 1536,
  mtimeMs: new Date(2026, 2, 5, 7, 4, 59, 999).getTime(),
  ...extra,
});

const model = (sessions, extra = {}) => ({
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

test('row renders project, id, size and local time', () => {
  const html = render(model([row()]));
  assert.ok(html.includes('<h1>agent-ops</h1>'));
  assert.ok(html.includes('<p class="sub">Reading /home/demo/.claude</p>'));
  for (const heading of ['Project', 'Session', 'Size', 'Modified']) assert.match(html, new RegExp(`<th[^>]*>${heading}</th>`));
  assert.ok(html.includes('<div class="table-wrap">'));
  assert.ok(html.includes('<span class="project stacked"><span class="project-name">checkout-api</span><span class="project-path">/Users/demo/sources/checkout-api</span></span>'));
  assert.ok(html.includes('<td class="id" data-label="Session" title="my-session">my-session</td>'));
  assert.ok(html.includes('<td class="num" data-label="Size">1.5 KB</td>'));
  assert.ok(html.includes('<td class="when" data-label="Modified">2026-03-05 07:04</td>'));
  assert.ok(!html.includes('derived path'));

  const sizes = [[0, '0 B'], [1023, '1023 B'], [1024, '1.0 KB'], [1048524, '1023.9 KB'], [1048525, '1.0 MB'], [1048575, '1.0 MB'], [1048576, '1.0 MB'], [1073741823, '1.0 GB'], [1610612736, '1.5 GB']];
  for (const [sizeBytes, shown] of sizes) {
    assert.ok(render(model([row({ sizeBytes })])).includes(`data-label="Size">${shown}</td>`), shown);
  }
});

test('markup in data is rendered as text', () => {
  const evil = '"><img src=x onerror=a>&';
  const escaped = '&quot;&gt;&lt;img src=x onerror=a&gt;&amp;';
  const html = render(model([row({ sessionId: evil, projectName: evil, projectPath: evil })], { claudeHome: evil }));
  assert.ok(!html.includes('<img'));
  assert.equal(countOccurrences(html, escaped), 5); // home, name, path, id and its title
  assert.ok(html.includes(`title="${escaped}"`));
});

test('derived row is marked and has no name', () => {
  const html = render(model([row({ derived: true, projectName: null, projectPath: '/a/b' })]));
  assert.ok(html.includes('<span class="project stacked"><span class="project-path">/a/b</span><span class="dim">derived path</span></span>'));
  assert.ok(!html.includes('project-name'));
});
