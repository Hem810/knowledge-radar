export { describeCounts } from '../../../src/lib/engine.js';

export const pct = (x) => `${Math.round((x || 0) * 100)}%`;

export const RISK = {
  critical: { label: 'Critical', tone: 'critical' },
  high: { label: 'High', tone: 'high' },
  medium: { label: 'Medium', tone: 'medium' },
  low: { label: 'Healthy', tone: 'low' },
  insufficient: { label: 'Too little data', tone: 'none' },
};

/** "3 days ago", "5 months ago" … */
export function ago(iso) {
  if (!iso) return 'never';
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
  if (days < 1) return 'today';
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
  const years = Math.floor(months / 12);
  return `${years} year${years === 1 ? '' : 's'} ago`;
}

/** Deactivated accounts all show as "Former user"; give each a stable, distinct label. */
export function personName(person, id) {
  if (!person) return 'Unknown person';
  if (person.active === false) return `Former teammate ·${(id || '').slice(-4)}`;
  return person.name;
}

export const initials = (name = '?') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

const AVATAR_COLORS = ['#1D7AFC', '#6E5DC6', '#1F845A', '#C25100', '#AE2E24', '#0B6E99', '#8F7EE7', '#5B7F24'];
export function avatarColor(id = '') {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export const sourceLabel = (source) => (source === 'confluence' ? 'Confluence space' : 'Jira space');
