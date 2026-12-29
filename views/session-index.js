// Body of the session list page. layout() is added by the route.
import { esc } from './layout.js';

const UNITS = ['KB', 'MB', 'GB'];

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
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

export function renderSessionIndex({ sessions, claudeHome }) {
  return `<h1>agent-ops</h1>
<p class="sub">Reading ${esc(claudeHome)}</p>
${renderTable(sessions)}`;
}
