import React, { useMemo, useState } from 'react';
import { AreaIcon, AvatarGroup, Badge, Button, HandoffTag, Icon, LinkButton, Person, RiskChange, RiskLozenge, Select, ShareBar, TextField } from '../components.jsx';
import { openLink } from '../api.js';
import { areaKind, num, plural, shortDate } from '../format.js';

const RISK_ORDER = { critical: 0, high: 1, medium: 2, low: 3, insufficient: 4 };

const FILTERS = [
  {
    id: 'attention',
    label: 'Needs attention',
    test: (a) => a.riskLevel === 'critical' || a.riskLevel === 'high',
    empty: ['No areas need attention', 'Right now, no area’s knowledge rests on a single person.'],
  },
  {
    id: 'all',
    label: 'All areas',
    test: (a) => a.riskLevel !== 'insufficient',
    empty: ['No areas yet', 'Run a scan to map the areas on this site.'],
  },
  {
    id: 'changed',
    label: 'Changed',
    test: (a, people, changes) => !!changes?.areas?.[a.id],
    empty: ['No changes since the previous scan', 'When an area gets riskier or improves between scans, it shows up here.'],
    onlyWithChanges: true,
  },
  {
    id: 'departed',
    label: 'Knowledge that left',
    test: (a, people) => a.top.some((t) => people[t.personId]?.active === false && t.share >= 0.15),
    empty: ['No knowledge has left with former teammates', 'When someone who held much of an area’s knowledge leaves, the area shows up here.'],
  },
];

const SORTS = {
  name: (a, b) => a.name.localeCompare(b.name),
  risk: (a, b) => RISK_ORDER[a.riskLevel] - RISK_ORDER[b.riskLevel] || b.itemCount - a.itemCount,
  bus: (a, b) => a.busFactor - b.busFactor || RISK_ORDER[a.riskLevel] - RISK_ORDER[b.riskLevel],
  activity: (a, b) => (b.lastActivity || '').localeCompare(a.lastActivity || ''),
};

const shareTone = (level) => (level === 'critical' || level === 'high' ? 'danger' : level === 'medium' ? 'warning' : 'neutral');

/** The main list: every area, riskiest first, with who holds its knowledge. */
export default function RadarView({ snapshot, onOpenArea }) {
  const [filter, setFilter] = useState('attention');
  const [source, setSource] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState({ key: 'risk', desc: false });
  const { areas, people, changes } = snapshot;
  // "Changed" only makes sense once there's a previous scan to compare with.
  const filters = useMemo(() => FILTERS.filter((f) => !f.onlyWithChanges || changes?.since), [changes]);

  const names = useMemo(() => Object.fromEntries(areas.map((a) => [a.id, a.name])), [areas]);
  const counts = useMemo(() => Object.fromEntries(filters.map((f) => [f.id, areas.filter((a) => f.test(a, people, changes)).length])), [areas, people, changes, filters]);

  const visible = useMemo(() => {
    const f = filters.find((x) => x.id === filter) || filters[0];
    const q = query.trim().toLowerCase();
    const rows = areas.filter(
      (a) =>
        f.test(a, people, changes) &&
        (source === 'all' || a.source === source) &&
        (!q || a.name.toLowerCase().includes(q) || (a.parentId && names[a.parentId]?.toLowerCase().includes(q))),
    );
    rows.sort(SORTS[sort.key]);
    return sort.desc ? rows.reverse() : rows;
  }, [areas, people, changes, filters, filter, source, query, names, sort]);

  const sortBy = (key) => setSort((s) => ({ key, desc: s.key === key ? !s.desc : false }));
  const th = (key, label, className = '', title) => (
    <th scope="col" className={className} aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none'} title={title}>
      <button type="button" className={`th-sort${sort.key === key ? ' is-sorted' : ''}`} onClick={() => sortBy(key)}>
        {label}
        <span className={`th-sort__arrow${sort.desc ? ' is-desc' : ''}`} aria-hidden="true">
          <Icon name="chevronDown" size={12} />
        </span>
      </button>
    </th>
  );

  const current = filters.find((x) => x.id === filter) || filters[0];
  return (
    <section aria-label="Risk radar">
      <div className="toolbar">
        <div className="button-group" role="group" aria-label="Show">
          {filters.map((f) => (
            <Button key={f.id} isSelected={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label} <Badge appearance={filter === f.id ? 'selected' : 'default'}>{counts[f.id]}</Badge>
            </Button>
          ))}
        </div>
        <div className="toolbar__end">
          <Select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source">
            <option value="all">Jira and Confluence</option>
            <option value="jira">Jira spaces</option>
            <option value="confluence">Confluence spaces</option>
          </Select>
          <TextField icon="search" placeholder="Filter by name" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter areas by name" />
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="table-empty">
          <h3 className="table-empty__title">{query ? `No areas match “${query.trim()}”` : current.empty[0]}</h3>
          <p className="meta">{query ? 'Try another name, or clear the filter.' : current.empty[1]}</p>
          {filter !== 'all' && (
            <Button appearance="subtle" onClick={() => setFilter('all')}>
              Show all areas
            </Button>
          )}
        </div>
      ) : (
        <table className="dt dt--radar">
          <caption className="visually-hidden">
            {current.label}: {plural(visible.length, 'area')}. Select an area to see who to ask and why.
          </caption>
          <thead>
            <tr>
              {th('name', 'Area', 'col-area')}
              {th('risk', 'Risk', 'col-risk')}
              <th scope="col" className="col-goto">Go-to person</th>
              <th scope="col" className="col-also">Also knows it</th>
              {th('bus', 'Bus factor', 'col-bus', 'The fewest people who together hold half of the area’s knowledge')}
              {th('activity', 'Last activity', 'col-activity')}
            </tr>
          </thead>
          <tbody>
            {visible.map((a) => {
              const [top, ...others] = a.top;
              const handoff = snapshot.handoffs?.[a.id];
              return (
                <tr key={a.id} className="dt__row" onClick={() => onOpenArea(a.id)}>
                  <td className="col-area">
                    <span className="area-cell">
                      <AreaIcon source={a.source} />
                      <span className="area-cell__text">
                        <LinkButton
                          className="area-cell__name"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenArea(a.id);
                          }}
                        >
                          {a.name}
                        </LinkButton>
                        <span className="area-cell__sub">
                          {areaKind(a, names)}
                          <span className="only-narrow"> · {a.lastActivity ? shortDate(a.lastActivity) : 'No activity'}</span>
                        </span>
                        {handoff && <HandoffTag handoff={handoff} onOpen={(h) => openLink(`/browse/${h.key}`)} />}
                      </span>
                    </span>
                  </td>
                  <td className="col-risk">
                    <span className="risk-cell">
                      <RiskLozenge level={a.riskLevel} />
                      <RiskChange change={changes?.areas?.[a.id]} since={changes?.since} />
                    </span>
                  </td>
                  <td className="col-goto">
                    {top ? (
                      <span className="goto">
                        <Person person={people[top.personId]} id={top.personId} />
                        <ShareBar share={top.share} tone={shareTone(a.riskLevel)} />
                      </span>
                    ) : (
                      <span className="meta">No one yet</span>
                    )}
                  </td>
                  <td className="col-also">{others.length ? <AvatarGroup people={people} entries={others} /> : <span className="meta">No one</span>}</td>
                  <td className="col-bus">
                    <Badge appearance={a.busFactor <= 1 ? 'danger' : a.busFactor === 2 ? 'warning' : 'default'}>{a.busFactor}</Badge>
                  </td>
                  <td className="col-activity">
                    <span className="stack">
                      <span>{a.lastActivity ? shortDate(a.lastActivity) : 'No activity'}</span>
                      <span className="meta">{a.source === 'confluence' ? plural(a.itemCount, 'page') : plural(a.itemCount, 'work item')}</span>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {visible.length > 0 && <p className="table-foot meta">{num(visible.length)} of {plural(areas.length, 'area')} · Select an area to see who to ask and why</p>}
    </section>
  );
}
