import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderSessionIndex } from '../views/session-index.js';
import { countOccurrences } from './oracle.js';

const WARNING = 'The limit value was not applied. Use a whole number from 1 to 1000. The default of 50 is in effect.';
const EMPTY = '<p class="empty">No Claude Code sessions found.</p>';
const UNREADABLE = '<p class="note">Could not read the Claude Code projects folder.</p>';

const row = { sessionId: 's', projectName: 'p', projectPath: '/p', derived: false, sizeBytes: 1, mtimeMs: 0 };

const render = (extra = {}) => renderSessionIndex({
  status: 'ok',
  sessions: [],
  total: 0,
  skippedProjects: 0,
  skippedFiles: 0,
  rejectedLinks: 0,
  claudeHome: '/home/demo/.claude',
  invalidLimit: false,
  ...extra,
});

// Each fragment is present and they appear in the given order.
function assertOrder(html, fragments) {
  const at = fragments.map((f) => html.indexOf(f));
  assert.ok(at.every((i) => i >= 0), `missing: ${fragments.filter((f) => !html.includes(f)).join(' | ')}`);
  assert.deepEqual(at, [...at].sort((a, b) => a - b), 'wrong block order');
}

test('warning is shown with empty and unreadable states', () => {
  for (const [state, block] of [[{}, EMPTY], [{ status: 'unreadable' }, UNREADABLE]]) {
    const html = render({ ...state, invalidLimit: true });
    assertOrder(html, ['Reading ', `<p class="note">${WARNING}</p>`, block]);
  }
  assert.ok(!render().includes(WARNING));
});

test('unreadable state replaces the empty state', () => {
  const html = render({ status: 'unreadable' });
  assertOrder(html, ['<p class="sub">Reading /home/demo/.claude</p>', UNREADABLE]);
  assert.equal(countOccurrences(html, 'class="note"'), 1);
  assert.ok(!html.includes('class="empty"'));
  assert.ok(!html.includes('<table'));
});

test('only skipped entries show empty state with counts', () => {
  const html = render({ skippedProjects: 1, skippedFiles: 2, rejectedLinks: 3 });
  assertOrder(html, [
    '<p class="note">Skipped projects that could not be read: 1</p>',
    '<p class="note">Skipped session files that could not be read: 2</p>',
    '<p class="note">Rejected links: 3</p>',
    EMPTY,
  ]);
  assert.equal(countOccurrences(html, 'class="note"'), 3);
  assert.ok(!html.includes('<table'));
});

test('a truncated list shows shown of total between the notes and the table', () => {
  const html = render({ sessions: [row, row], total: 5, rejectedLinks: 1, invalidLimit: true });
  assertOrder(html, [WARNING, 'Rejected links: 1', '<p class="sub">Showing 2 of 5 sessions</p>', '<table']);
  assert.ok(!html.includes('class="empty"'));
  const whole = render({ sessions: [row, row], total: 2 });
  assert.ok(!whole.includes('Showing'));
  assert.equal(countOccurrences(whole, 'class="note"'), 0);
});
