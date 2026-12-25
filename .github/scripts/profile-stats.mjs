// Draws the stat badges and contribution graph shown in README.md.
// Runs in GitHub Actions with the built-in token; no packages needed.
import { mkdir, writeFile } from 'node:fs/promises';

const login = process.env.GITHUB_REPOSITORY_OWNER;
const OUT = 'assets/stats';
const DAYS = 30;
const FONT = `font-family="Inter,'Segoe UI',Helvetica,Arial,sans-serif"`;

const query = `query($login: String!) {
  user(login: $login) {
    followers { totalCount }
    repositories(ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) { totalCount }
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query, variables: { login } }),
});
const body = await res.json();
if (!res.ok || body.errors || !body.data?.user) {
  throw new Error(`GitHub API request failed (${res.status}): ${JSON.stringify(body.errors ?? body)}`);
}
const { followers, repositories, contributionsCollection } = body.data.user;
const calendar = contributionsCollection.contributionCalendar;

function badge(label, value) {
  const text = label.toUpperCase();
  const number = value.toLocaleString('en-US');
  const labelWidth = Math.round(text.length * 9.1);
  const numberWidth = Math.round(number.length * 9);
  const width = labelWidth + numberWidth + 44;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="32" viewBox="0 0 ${width} 32" role="img" aria-label="${label}: ${number}">
  <rect x=".5" y=".5" width="${width - 1}" height="31" rx="2" fill="#000" stroke="#484f58"/>
  <g fill="#fff" ${FONT} font-size="11.5" font-weight="700">
    <text x="14" y="20.5" textLength="${labelWidth}">${text}</text>
    <text x="${labelWidth + 30}" y="20.5" textLength="${numberWidth}">${number}</text>
  </g>
</svg>
`;
}

function graph(days) {
  const W = 846, H = 300, left = 52, right = 24, top = 58, bottom = 44;
  const max = Math.max(...days.map((d) => d.contributionCount));
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((s) => max / s <= 4) ?? Math.ceil(max / 4);
  const ceiling = Math.max(step, Math.ceil(max / step) * step);
  const x = (i) => +(left + (i * (W - left - right)) / (days.length - 1)).toFixed(1);
  const y = (v) => +(H - bottom - (v / ceiling) * (H - top - bottom)).toFixed(1);
  const line = days.map((d, i) => `${i ? 'L' : 'M'}${x(i)} ${y(d.contributionCount)}`).join('');
  const label = (date) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

  let grid = '';
  for (let v = 0; v <= ceiling; v += step) {
    grid += `  <path d="M${left} ${y(v)}H${W - right}" stroke="#30363d"/>\n`;
    grid += `  <text x="${left - 10}" y="${y(v) + 4}" text-anchor="end">${v}</text>\n`;
  }
  const last = days.length - 1;
  for (let i = last % 7; i <= last; i += 7) {
    grid += `  <text x="${x(i)}" y="${H - 18}" text-anchor="${i === last ? 'end' : 'middle'}">${label(days[i].date)}</text>\n`;
  }
  const total = days.reduce((sum, d) => sum + d.contributionCount, 0);
  const dots = days
    .map((d, i) => (d.contributionCount ? `<circle cx="${x(i)}" cy="${y(d.contributionCount)}" r="4"/>` : ''))
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${total} contributions in the last ${days.length} days">
  <defs><pattern id="tone" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="3" cy="3" r="1.4" fill="#fff"/></pattern></defs>
  <rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="2" fill="#000" stroke="#484f58"/>
  <g ${FONT} font-size="12" fill="#9da7b3">
  <text x="${left}" y="32" fill="#fff" font-size="14" font-weight="700">Contributions per day, last ${days.length} days</text>
${grid}  </g>
  <path d="${line}L${x(last)} ${y(0)}L${x(0)} ${y(0)}Z" fill="url(#tone)" fill-opacity=".7"/>
  <path d="${line}" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
  <g fill="#fff" stroke="#000" stroke-width="2">${dots}</g>
</svg>
`;
}

const days = calendar.weeks.flatMap((w) => w.contributionDays).slice(-DAYS);
await mkdir(OUT, { recursive: true });
await Promise.all([
  writeFile(`${OUT}/repositories.svg`, badge('Repositories', repositories.totalCount)),
  writeFile(`${OUT}/followers.svg`, badge('Followers', followers.totalCount)),
  writeFile(`${OUT}/contributions.svg`, badge('Contributions past year', calendar.totalContributions)),
  writeFile(`${OUT}/graph.svg`, graph(days)),
]);
console.log(`Drew stats for ${login}: ${calendar.totalContributions} contributions in the past year.`);
