import React, { useMemo, useState } from 'react';
import { Person, RiskLozenge, ShareBar, SourceIcon, Avatar } from '../components.jsx';
import { pct, ago, personName } from '../format.js';

const FILTERS = [
  { id: 'attention', label: 'Needs attention', test: (a) => ['critical', 'high'].includes(a.riskLevel) },
  { id: 'all', label: 'All areas', test: (a) => a.riskLevel !== 'insufficient' },
  { id: 'departed', label: 'Knowledge that left', test: (a, people) => a.top.some((t) => people[t.personId]?.active === false && t.share >= 0.15) },
];

/** The main list: every area, riskiest first, with who holds its knowledge. */
export default function RadarView({ snapshot, onOpenArea }) {
  const [filter, setFilter] = useState('attention');
  const [source, setSource] = useState('all');
  const [query, setQuery] = useState('');
  const { areas, people } = snapshot;

  const names = useMemo(() => Object.fromEntries(areas.map((a) => [a.id, a.name])), [areas]);

  const visible = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter);
    const q = query.trim().toLowerCase();
    return areas.filter(
      (a) =>
        f.test(a, people) &&
        (source === 'all' || a.source === source) &&
        (!q || a.name.toLowerCase().includes(q) || (a.parentId && names[a.parentId]?.toLowerCase().includes(q))),
    );
  }, [areas, people, filter, source, query, names]);

  return (
    <section>
      <div className="toolbar">
        <div className="segmented" role="tablist">
          {FILTERS.map((f) => (
            <button key={f.id} role="tab" aria-selected={filter === f.id} className={filter === f.id ? 'is-active' : ''} onClick={() => setFilter(f.id)}>
              {f.label}
              <span className="count">{areas.filter((a) => f.test(a, people)).length}</span>
            </button>
          ))}
        </div>
        <div className="toolbar__right">
          <select className="select" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source">
            <option value="all">Jira + Confluence</option>
            <option value="jira">Jira spaces</option>
            <option value="confluence">Confluence spaces</option>
          </select>
          <input className="input" placeholder="Filter areas…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      <div className="table" role="table">
        <div className="table__head" role="row">
          <span>Risk</span>
          <span>Area</span>
          <span title="How many people hold half of the knowledge">Bus factor</span>
          <span>Go-to person</span>
          <span>Also knows it</span>
          <span>Activity</span>
        </div>
        {visible.length === 0 && <div className="table__empty">No areas match. Try “All areas”.</div>}
        {visible.map((a) => {
          const [top, ...others] = a.top;
          return (
            <button key={a.id} className="table__row" role="row" onClick={() => onOpenArea(a.id)}>
              <span><RiskLozenge level={a.riskLevel} /></span>
              <span className="area-cell">
                <SourceIcon source={a.source} />
                <span>
                  <span className="area-cell__name">{a.name}</span>
                  <span className="area-cell__sub">{a.parentId ? `in ${names[a.parentId] || a.parentId.split(':')[1]}` : a.source === 'confluence' ? 'Confluence space' : 'Jira space'}</span>
                  {snapshot.handoffs?.[a.id] && (
                    <span className="tag tag--handoff" title="A knowledge-handoff task is open for this area">Handoff · {snapshot.handoffs[a.id].key}</span>
                  )}
                </span>
              </span>
              <span>
                <span className={`bus bus--${Math.min(a.busFactor, 3)}`}>{a.busFactor}</span>
              </span>
              <span className="goto">
                {top ? (
                  <>
                    <Person person={people[top.personId]} id={top.personId} />
                    <ShareBar share={top.share} tone={a.riskLevel === 'critical' ? 'critical' : a.riskLevel === 'high' ? 'high' : 'brand'} />
                  </>
                ) : (
                  '—'
                )}
              </span>
              <span className="avatars">
                {others.length === 0 && <span className="muted">No one</span>}
                {others.map((o) => (
                  <span key={o.personId} title={`${personName(people[o.personId], o.personId)} · ${pct(o.share)}`}>
                    <Avatar person={people[o.personId]} id={o.personId} size={24} />
                  </span>
                ))}
              </span>
              <span className="muted small">
                {a.itemCount} {a.source === 'confluence' ? 'pages' : 'items'}
                <br />
                {ago(a.lastActivity)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
