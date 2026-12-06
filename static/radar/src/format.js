export { describeCounts } from '../../../src/lib/engine.js';

export const pct = (x) => `${Math.round((x || 0) * 100)}%`;
export const num = (n) => (n ?? 0).toLocaleString('en-US');
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/**
 * Risk levels, and how each is shown. Lozenges follow ADS appearances; section messages
 * use warning (not error, which ADS reserves for failures).
 */
export const RISK = {
  critical: {
    label: 'Critical', lozenge: 'removed', bold: true, message: 'warning',
    title: 'Critical knowledge risk', stat: 'Critical areas', hint: 'One person holds the knowledge of active work, or the expert has left',
  },
  high: {
    label: 'High', lozenge: 'removed', message: 'warning',
    title: 'High knowledge risk', stat: 'High-risk areas', hint: 'One person holds most of the knowledge',
  },
  medium: {
    label: 'Medium', lozenge: 'moved', message: 'information',
    title: 'Medium knowledge risk', stat: 'Medium-risk areas', hint: 'Two people hold it, or the work has gone quiet',
  },
  low: {
    label: 'Healthy', lozenge: 'success', message: 'success',
    title: 'Knowledge is well shared', stat: 'Healthy areas', hint: 'Three or more people share the knowledge',
  },
  insufficient: {
    label: 'Too little data', lozenge: 'default', message: 'information',
    title: 'Not enough activity to judge', stat: 'Too little data', hint: '',
  },
};

/** Lower is riskier. */
export const RISK_ORDER = { critical: 0, high: 1, medium: 2, low: 3, insufficient: 4 };

/** 'worse' | 'better' | 'new' for an entry of snapshot.changes.areas. */
export const changeDirection = (c) => (!c ? null : !c.from ? 'new' : RISK_ORDER[c.to] < RISK_ORDER[c.from] ? 'worse' : 'better');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Mar 10, 2026" (ADS short date). */
export function shortDate(iso) {
  const d = new Date(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/**
 * ADS relative time: "Just now", "5 minutes ago", "3 hours ago", "Yesterday",
 * "4 days ago", and a date beyond a week.
 */
export function when(iso) {
  if (!iso) return 'Never';
  const ms = Date.now() - Date.parse(iso);
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${plural(minutes, 'minute')} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${plural(hours, 'hour')} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days <= 7) return `${days} days ago`;
  return shortDate(iso);
}

/** Lower-case form for use mid-sentence ("updated 3 hours ago", "active yesterday"). */
export const whenLower = (iso) => {
  const w = when(iso);
  return /^[A-Z][a-z]/.test(w) && !MONTHS.some((m) => w.startsWith(m)) ? w[0].toLowerCase() + w.slice(1) : w;
};

/** Deactivated accounts all come back as "Former user"; give each a stable, distinct label. */
export function personName(person, id) {
  if (!person) return 'Unknown person';
  if (person.active === false) return `Former teammate ${(id || '').replace(/[^a-z0-9]/gi, '').slice(-3).toUpperCase()}`;
  return person.name;
}

export const firstName = (person, id) => (person?.active === false ? personName(person, id) : personName(person, id).split(' ')[0]);

export const initials = (name = '?') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

// ADS accent colors (they adapt to light and dark themes), with light-theme fallbacks.
const AVATAR_COLORS = [
  'var(--ds-background-accent-blue-bolder, #1868DB)',
  'var(--ds-background-accent-purple-bolder, #964AC0)',
  'var(--ds-background-accent-green-bolder, #1F845A)',
  'var(--ds-background-accent-orange-bolder, #BD5B00)',
  'var(--ds-background-accent-teal-bolder, #227D9B)',
  'var(--ds-background-accent-magenta-bolder, #AE4787)',
  'var(--ds-background-accent-red-bolder, #C9372C)',
  'var(--ds-background-accent-lime-bolder, #5B7F24)',
];
export function avatarColor(id = '') {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export const sourceLabel = (source) => (source === 'confluence' ? 'Confluence space' : 'Jira space');

/** "Component in Payments", "Jira space" or "Confluence space". */
export const areaKind = (area, names) =>
  area.parentId ? `Component in ${names?.[area.parentId] || area.parentId.split(':')[1]}` : sourceLabel(area.source);

/** Teams as "Payments, Platform Engineering +3 more". */
export function teamList(teams, max = 2) {
  if (!teams?.length) return '';
  const shown = teams.slice(0, max).join(', ');
  return teams.length > max ? `${shown} +${teams.length - max} more` : shown;
}
