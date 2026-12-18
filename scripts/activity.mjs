// Draws assets/activity.svg, assets/activity-mobile.svg and assets/pins/*.svg from the public contribution
// calendar on github.com. No dependencies: run with `node scripts/activity.mjs`.
import { writeFile, mkdir } from 'node:fs/promises';

const USER = process.env.GH_USER || 'swetajha3';
const C = {
  bg: '#0d1117', panel: '#161b22', border: '#30363d', grid: '#21262d',
  text: '#c9d1d9', muted: '#8b949e', blue: '#2f81f7', sky: '#79c0ff',
  levels: ['#21262d', '#0c2d6b', '#1158c7', '#2f81f7', '#79c0ff'],
};
const MONO = "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace";
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

async function getDays() {
  const res = await fetch(`https://github.com/users/${USER}/contributions`, {
    headers: { 'User-Agent': 'profile-readme-activity' },
  });
  if (!res.ok) throw new Error(`contributions page: HTTP ${res.status}`);
  const html = await res.text();

  const counts = {};
  for (const m of html.matchAll(/<tool-tip[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
    const n = m[2].trim().match(/^(\d[\d,]*|No) contributions?/);
    if (n) counts[m[1]] = n[1] === 'No' ? 0 : Number(n[1].replace(/,/g, ''));
  }
  const days = [];
  for (const m of html.matchAll(/<td\b[^>]*ContributionCalendar-day[^>]*>/g)) {
    const tag = m[0];
    const date = tag.match(/data-date="([\d-]+)"/)?.[1];
    const id = tag.match(/\bid="([^"]+)"/)?.[1];
    const level = Number(tag.match(/data-level="(\d)"/)?.[1] ?? 0);
    if (date) days.push({ date, level, count: counts[id] ?? (level ? 1 : 0) });
  }
  if (days.length < 300) throw new Error(`only ${days.length} days parsed; page format changed?`);
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

const d = (s) => new Date(s + 'T00:00:00Z');
const label = (s) => `${d(s).getUTCDate()} ${MON[d(s).getUTCMonth()]}`;

function streaks(days) {
  let best = 0, run = 0;
  for (const x of days) { run = x.count ? run + 1 : 0; best = Math.max(best, run); }
  // today may not have contributions yet: don't break the current streak for it
  let cur = 0, i = days.length - 1;
  if (days[i] && !days[i].count) i--;
  for (; i >= 0 && days[i].count; i--) cur++;
  return { cur, best };
}

function dots(x, y) {
  return ['#ff5f56', '#ffbd2e', '#27c93f']
    .map((c, i) => `<circle cx="${x + i * 18}" cy="${y}" r="6" fill="${c}"/>`).join('');
}

// One panel: stat tiles, a 30-day line chart and the year calendar.
// Text sizes are chosen for the ~870px a README image is shown at.
function activitySVG(days) {
  const W = 1000;
  const last = days.slice(-30);
  const year = days.reduce((s, x) => s + x.count, 0);
  const month = last.reduce((s, x) => s + x.count, 0);
  const { cur, best } = streaks(days);
  const plural = (n) => n + (n === 1 ? ' day' : ' days');

  // stat tiles
  const tw = (W - 48 - 3 * 16) / 4;
  const tile = (i, v, k) => `<g transform="translate(${24 + i * (tw + 16)},64)">
    <rect width="${tw}" height="60" rx="8" fill="${C.bg}" stroke="${C.border}"/>
    <text x="16" y="28" class="v">${v}</text><text x="16" y="48" class="m">${k}</text></g>`;

  // 30-day line chart
  const cx0 = 64, cx1 = W - 36, cy0 = 176, cy1 = 280;
  const max = Math.max(4, ...last.map((x) => x.count));
  const top = Math.ceil(max / 4) * 4;
  const X = (i) => cx0 + (i * (cx1 - cx0)) / (last.length - 1);
  const Y = (v) => cy1 - (v / top) * (cy1 - cy0);
  const pts = last.map((x, i) => `${X(i).toFixed(1)},${Y(x.count).toFixed(1)}`);
  const grid = [0, 2, 4].map((k) => {
    const v = (top / 4) * k, y = Y(v).toFixed(1);
    return `<line x1="${cx0}" x2="${cx1}" y1="${y}" y2="${y}" stroke="${C.grid}"/>` +
      `<text x="${cx0 - 12}" y="${+y + 5}" text-anchor="end" class="m">${v}</text>`;
  }).join('');
  const xl = last.map((x, i) => (i % 5 === 0 || i === last.length - 1)
    ? `<text x="${X(i).toFixed(1)}" y="${cy1 + 24}" text-anchor="middle" class="m">${label(x.date)}</text>` : '').join('');
  const marks = last.map((x, i) => x.count
    ? `<circle cx="${X(i).toFixed(1)}" cy="${Y(x.count).toFixed(1)}" r="3.5" fill="${C.bg}" stroke="${C.sky}" stroke-width="2"/>` : '').join('');

  // year calendar
  const cs = 13, gap = 4, step = cs + gap, gx = 64, gy = 374;
  const first = d(days[0].date).getUTCDay();
  let cells = '', months = '', lastMonth = -1;
  const cols = Math.ceil((days.length + first) / 7);
  days.forEach((x, i) => {
    const col = Math.floor((i + first) / 7), dow = (i + first) % 7;
    cells += `<rect x="${gx + col * step}" y="${gy + dow * step}" width="${cs}" height="${cs}" rx="2.5" fill="${C.levels[x.level]}"><title>${x.count} on ${x.date}</title></rect>`;
    const m = d(x.date).getUTCMonth();
    if (m !== lastMonth && dow === 0 && col < cols - 2) {
      months += `<text x="${gx + col * step}" y="${gy - 10}" class="m">${MON[m]}</text>`;
      lastMonth = m;
    }
  });
  const wd = [[1, 'Mon'], [3, 'Wed'], [5, 'Fri']]
    .map(([r, t]) => `<text x="${gx - 12}" y="${gy + r * step + 11}" text-anchor="end" class="m">${t}</text>`).join('');
  const H = gy + 7 * step + 44;
  const legX = W - 24 - 5 * step - 44;
  const legend = `<text x="${legX - 8}" y="${H - 18}" text-anchor="end" class="m">less</text>` +
    C.levels.map((c, i) => `<rect x="${legX + i * step}" y="${H - 30}" width="${cs}" height="${cs}" rx="2.5" fill="${c}"/>`).join('') +
    `<text x="${legX + 5 * step + 4}" y="${H - 18}" class="m">more</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${USER}: ${year} contributions in the last year, ${month} in the last 30 days, current streak ${plural(cur)}, longest ${plural(best)}">
<style>
  text{font-family:${MONO}}
  .m{font-size:14px;fill:${C.muted}} .h{font-size:15px;fill:${C.text}} .v{font-size:24px;font-weight:700;fill:${C.blue}}
  .line{stroke-dasharray:2000;stroke-dashoffset:2000;animation:draw 2.2s ease-out forwards}
  @keyframes draw{to{stroke-dashoffset:0}}
</style>
<defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="${C.blue}" stop-opacity=".45"/><stop offset="1" stop-color="${C.blue}" stop-opacity="0"/>
</linearGradient></defs>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="12" fill="${C.panel}" stroke="${C.border}"/>
<path d="M.5 44.5h${W - 1}" stroke="${C.border}"/>
${dots(24, 22)}
<text x="${W / 2}" y="27" text-anchor="middle" class="m">~/activity  ·  ${USER}</text>
${tile(0, year, 'contributions, 1 yr')}${tile(1, month, 'last 30 days')}${tile(2, plural(cur), 'current streak')}${tile(3, plural(best), 'longest streak')}
<text x="24" y="${cy0 - 18}" class="h"><tspan fill="${C.blue}">$</tspan> plot --days 30</text>
${grid}
<polygon points="${cx0},${cy1} ${pts.join(' ')} ${cx1},${cy1}" fill="url(#fill)"/>
<polyline class="line" points="${pts.join(' ')}" fill="none" stroke="${C.blue}" stroke-width="2.5" stroke-linejoin="round"/>
${marks}${xl}
<text x="24" y="${gy - 36}" class="h"><tspan fill="${C.blue}">$</tspan> calendar --last-year</text>
${months}${wd}${cells}
<text x="24" y="${H - 18}" class="m">updated ${days[days.length - 1].date}</text>
${legend}
</svg>
`;
}

// Phone layout of the same panel (README swaps it in under 600px via <picture>):
// 2x2 stat tiles, the 30-day chart and only the last 24 weeks of the calendar,
// with type sized for a ~340px screen.
function activityMobileSVG(days) {
  const W = 480;
  const last = days.slice(-30);
  const year = days.reduce((s, x) => s + x.count, 0);
  const month = last.reduce((s, x) => s + x.count, 0);
  const { cur, best } = streaks(days);
  const plural = (n) => n + (n === 1 ? ' day' : ' days');

  const tw = (W - 48 - 16) / 2;
  const tile = (i, v, k) => `<g transform="translate(${24 + (i % 2) * (tw + 16)},${64 + Math.floor(i / 2) * 80})">
    <rect width="${tw}" height="66" rx="8" fill="${C.bg}" stroke="${C.border}"/>
    <text x="16" y="31" class="v">${v}</text><text x="16" y="54" class="m">${k}</text></g>`;

  const cx0 = 56, cx1 = W - 32, cy0 = 266, cy1 = 366;
  const max = Math.max(4, ...last.map((x) => x.count));
  const top = Math.ceil(max / 4) * 4;
  const X = (i) => cx0 + (i * (cx1 - cx0)) / (last.length - 1);
  const Y = (v) => cy1 - (v / top) * (cy1 - cy0);
  const pts = last.map((x, i) => `${X(i).toFixed(1)},${Y(x.count).toFixed(1)}`);
  const grid = [0, 2, 4].map((k) => {
    const v = (top / 4) * k, y = Y(v).toFixed(1);
    return `<line x1="${cx0}" x2="${cx1}" y1="${y}" y2="${y}" stroke="${C.grid}"/>` +
      `<text x="${cx0 - 10}" y="${+y + 5}" text-anchor="end" class="m">${v}</text>`;
  }).join('');
  const n = last.length - 1;
  const xl = [0, 10, 20, n].map((i) =>
    `<text x="${X(i).toFixed(1)}" y="${cy1 + 26}" text-anchor="${i === 0 ? 'start' : i === n ? 'end' : 'middle'}" class="m">${label(last[i].date)}</text>`).join('');
  const marks = last.map((x, i) => x.count
    ? `<circle cx="${X(i).toFixed(1)}" cy="${Y(x.count).toFixed(1)}" r="3.5" fill="${C.bg}" stroke="${C.sky}" stroke-width="2"/>` : '').join('');

  // last 24 weeks, starting on a Sunday
  const weeks = 24;
  let s0 = Math.max(0, days.length - weeks * 7);
  while (s0 < days.length && d(days[s0].date).getUTCDay() !== 0) s0++;
  const recent = days.slice(s0);
  const cs = 14, gap = 3, step = cs + gap, gx = 60, gy = 470;
  let cells = '', months = '', lastMonth = -1;
  const cols = Math.ceil(recent.length / 7);
  recent.forEach((x, i) => {
    const col = Math.floor(i / 7), dow = i % 7;
    cells += `<rect x="${gx + col * step}" y="${gy + dow * step}" width="${cs}" height="${cs}" rx="2.5" fill="${C.levels[x.level]}"><title>${x.count} on ${x.date}</title></rect>`;
    const m = d(x.date).getUTCMonth();
    if (m !== lastMonth && dow === 0 && col < cols - 2) {
      months += `<text x="${gx + col * step}" y="${gy - 10}" class="m">${MON[m]}</text>`;
      lastMonth = m;
    }
  });
  const wd = [[1, 'Mon'], [3, 'Wed'], [5, 'Fri']]
    .map(([r, t]) => `<text x="${gx - 10}" y="${gy + r * step + 12}" text-anchor="end" class="m">${t}</text>`).join('');
  const H = gy + 7 * step + 54;
  const lstep = 16, legX = W - 24 - 5 * lstep - 40;
  const legend = `<text x="${legX - 8}" y="${H - 20}" text-anchor="end" class="m">less</text>` +
    C.levels.map((c, i) => `<rect x="${legX + i * lstep}" y="${H - 32}" width="13" height="13" rx="2.5" fill="${c}"/>`).join('') +
    `<text x="${legX + 5 * lstep + 4}" y="${H - 20}" class="m">more</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${USER}: ${year} contributions in the last year, ${month} in the last 30 days, current streak ${plural(cur)}, longest ${plural(best)}">
<style>
  text{font-family:${MONO}}
  .m{font-size:15px;fill:${C.muted}} .h{font-size:16px;fill:${C.text}} .v{font-size:26px;font-weight:700;fill:${C.blue}}
  .line{stroke-dasharray:2000;stroke-dashoffset:2000;animation:draw 2.2s ease-out forwards}
  @keyframes draw{to{stroke-dashoffset:0}}
</style>
<defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="${C.blue}" stop-opacity=".45"/><stop offset="1" stop-color="${C.blue}" stop-opacity="0"/>
</linearGradient></defs>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="12" fill="${C.panel}" stroke="${C.border}"/>
<path d="M.5 44.5h${W - 1}" stroke="${C.border}"/>
${dots(24, 22)}
<text x="${W - 24}" y="27" text-anchor="end" class="m">~/activity</text>
${tile(0, year, 'past year')}${tile(1, month, 'last 30 days')}${tile(2, plural(cur), 'current streak')}${tile(3, plural(best), 'longest streak')}
<text x="24" y="${cy0 - 20}" class="h"><tspan fill="${C.blue}">$</tspan> plot --days 30</text>
${grid}
<polygon points="${cx0},${cy1} ${pts.join(' ')} ${cx1},${cy1}" fill="url(#fill)"/>
<polyline class="line" points="${pts.join(' ')}" fill="none" stroke="${C.blue}" stroke-width="2.5" stroke-linejoin="round"/>
${marks}${xl}
<text x="24" y="${gy - 38}" class="h"><tspan fill="${C.blue}">$</tspan> calendar --weeks ${weeks}</text>
${months}${wd}${cells}
<text x="24" y="${H - 20}" class="m">updated ${days[days.length - 1].date}</text>
${legend}
</svg>
`;
}

// ---- featured project cards ----------------------------------------------------
// hook: the line shown under the name. desc: used when the repo has no description.
const PINS = {
  'passpay-escrow': {
    hook: 'crypto, minus the part where you lose your seed phrase. built for a stellar hackathon.',
    desc: 'Passkey sign-in instead of seed phrases, plus a USDC escrow verified end to end on Stellar testnet.',
  },
  'Agentshield': {
    hook: 'an AI agent with your card is fine. an AI agent with your card and no rules is a story.',
    desc: 'Checks every payment an AI agent tries to make, and stops the ones that break your rules.',
  },
  'ascii-tree': {
    hook: 'a christmas tree made of text that you decorate by waving at your webcam.',
    desc: 'A Christmas tree made of text, with webcam hand-gesture control and a shared letter wall.',
  },
  'digital-photobooth': {
    hook: 'the photobooth, minus the queue and the coins.',
    desc: 'Memory Booth: a digital photobooth. Strike a pose and take home a little photo strip.',
  },
};
const LANG = {
  TypeScript: '#3178c6', JavaScript: '#f1e05a', HTML: '#e34c26', CSS: '#663399', Go: '#00add8',
  Java: '#b07219', Rust: '#dea584', Solidity: '#aa6746', Python: '#3572a5', C: '#555555',
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Wraps at word boundaries; never drops words (a long text just gets more lines).
function wrap(text, max) {
  const out = [''];
  for (const w of text.split(/\s+/)) {
    const cur = out[out.length - 1];
    if ((cur + ' ' + w).trim().length <= max) out[out.length - 1] = (cur + ' ' + w).trim();
    else out.push(w);
  }
  return out;
}

async function getRepo(name) {
  const headers = { 'User-Agent': 'profile-readme-activity', Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/repos/${USER}/${name}`, { headers });
  if (!res.ok) throw new Error(`repo ${name}: HTTP ${res.status}`);
  return res.json();
}

// Cards are 400px wide: two fit side by side on desktop, and on a phone each
// one gets the full width instead of being squeezed into half of it.
// All cards share one height (from the longest hook and description) so the grid lines up.
function pinSVGs(repos) {
  const W = 400;
  const laid = repos.map((r) => ({
    r,
    hook: wrap(PINS[r.name].hook, 38),
    desc: wrap(r.description || PINS[r.name].desc, 41),
  }));
  const hookN = Math.max(...laid.map((x) => x.hook.length));
  const descN = Math.max(...laid.map((x) => x.desc.length));
  const descY = 72 + hookN * 22 + 10;
  const footY = descY + (descN - 1) * 19 + 34;
  const H = footY + 22;

  return laid.map(({ r, hook, desc }) => {
    let x = 24, foot = '';
    if (r.language) {
      foot += `<circle cx="${x + 6}" cy="${footY - 5}" r="6" fill="${LANG[r.language] || C.muted}"/><text x="${x + 18}" y="${footY}" class="m">${esc(r.language)}</text>`;
      x += 34 + r.language.length * 8.4;
    }
    foot += `<path transform="translate(${x},${footY - 13})" fill="${C.muted}" d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.75.75 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z"/><text x="${x + 22}" y="${footY}" class="m">${r.stargazers_count}</text>`;
    x += 54;
    foot += `<path transform="translate(${x},${footY - 13})" fill="${C.muted}" d="M5 5.372v.878c0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75v-.878a2.25 2.25 0 1 1 1.5 0v.878a2.25 2.25 0 0 1-2.25 2.25h-1.5v2.128a2.251 2.251 0 1 1-1.5 0V8.5h-1.5A2.25 2.25 0 0 1 3.5 6.25v-.878a2.25 2.25 0 1 1 1.5 0ZM5 3.25a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Zm6.75.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm-3 8.75a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0Z"/><text x="${x + 22}" y="${footY}" class="m">${r.forks_count}</text>`;
    if (r.fork) foot += `<text x="${W - 24}" y="${footY}" text-anchor="end" class="m">fork</text>`;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(r.name)}: ${esc(PINS[r.name].hook)} ${esc(desc.join(' '))}">
<style>text{font-family:${MONO}} .n{font-size:18px;font-weight:700;fill:${C.blue}} .k{font-size:15px;fill:${C.text}} .d{font-size:14px;fill:${C.muted}} .m{font-size:13px;fill:${C.muted}}</style>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="12" fill="${C.panel}" stroke="${C.border}"/>
<path transform="translate(24,23)" fill="${C.muted}" d="M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.25.25 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z"/>
<text x="50" y="37" class="n">${esc(r.name)}</text>
${hook.map((l, i) => `<text x="24" y="${72 + i * 22}" class="k">${esc(l)}</text>`).join('')}
${desc.map((l, i) => `<text x="24" y="${descY + i * 19}" class="d">${esc(l)}</text>`).join('')}
${foot}
</svg>
`;
    return [r.name, svg];
  });
}

const days = await getDays();
await mkdir(new URL('../assets/pins/', import.meta.url), { recursive: true });
await writeFile(new URL('../assets/activity.svg', import.meta.url), activitySVG(days));
await writeFile(new URL('../assets/activity-mobile.svg', import.meta.url), activityMobileSVG(days));
const repos = [];
for (const name of Object.keys(PINS)) repos.push(await getRepo(name));
for (const [name, svg] of pinSVGs(repos)) {
  await writeFile(new URL(`../assets/pins/${name}.svg`, import.meta.url), svg);
}
console.log(`wrote assets/activity.svg + activity-mobile.svg (${days.length} days) and ${repos.length} project cards`);
