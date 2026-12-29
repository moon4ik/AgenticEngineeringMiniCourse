// Body of the session list page. layout() is added by the route.
import { empty, esc } from './layout.js';

// The bounds of `?limit=`: the route applies them and the warning below states them.
export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 1000;

const UNITS = ['KB', 'MB', 'GB'];

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  let value = bytes / 1024;
  let unit = 0;
  // Compare the rounded value, so that "1024.0 KB" is shown as "1.0 MB".
  while (Number(value.toFixed(1)) >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${UNITS[unit]}`;
}

// Local time, built by hand so every system prints the same shape. Seconds are dropped.
function formatTime(ms) {
  const date = new Date(ms);
  const two = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

function projectCell({ projectName, projectPath, derived }) {
  const name = projectName === null ? '' : `<span class="project-name">${esc(projectName)}</span>`;
  const mark = derived ? '<span class="dim">derived path</span>' : '';
  return `<span class="project stacked">${name}<span class="project-path">${esc(projectPath)}</span>${mark}</span>`;
}

function renderRow(session) {
  const id = esc(session.sessionId);
  return `<tr>
<td data-label="Project">${projectCell(session)}</td>
<td class="id" data-label="Session" title="${id}">${id}</td>
<td class="num" data-label="Size">${formatSize(session.sizeBytes)}</td>
<td class="when" data-label="Modified">${formatTime(session.mtimeMs)}</td>
</tr>`;
}

function renderTable(sessions) {
  return `<div class="table-wrap">
<table>
<thead><tr><th>Project</th><th>Session</th><th class="num">Size</th><th>Modified</th></tr></thead>
<tbody>
${sessions.map(renderRow).join('\n')}
</tbody>
</table>
</div>`;
}

const note = (message) => `<p class="note">${esc(message)}</p>`;

// Why the list may be incomplete. The rejected limit value is never echoed back.
function notices({ invalidLimit, skippedProjects, skippedFiles, rejectedLinks }) {
  return [
    invalidLimit && `The limit value was not applied. Use a whole number from 1 to ${MAX_LIMIT}. The default of ${DEFAULT_LIMIT} is in effect.`,
    skippedProjects > 0 && `Skipped projects that could not be read: ${skippedProjects}`,
    skippedFiles > 0 && `Skipped session files that could not be read: ${skippedFiles}`,
    rejectedLinks > 0 && `Rejected links: ${rejectedLinks}`,
  ].filter(Boolean).map(note);
}

function content({ status, sessions, total }) {
  if (status === 'unreadable') return [note('Could not read the Claude Code projects folder.')];
  if (total === 0) return [empty('No Claude Code sessions found.')];
  const count = total > sessions.length ? [`<p class="sub">Showing ${sessions.length} of ${total} sessions</p>`] : [];
  return [...count, renderTable(sessions)];
}

export function renderSessionIndex(model) {
  return [
    '<h1>agent-ops</h1>',
    `<p class="sub">Reading ${esc(model.claudeHome)}</p>`,
    ...notices(model),
    ...content(model),
  ].join('\n');
}
