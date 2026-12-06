import React, { useEffect, useMemo, useState } from 'react';
import { simulate, openLink } from '../api.js';
import { AreaIcon, Avatar, Badge, Button, EmptyState, HandoffTag, Icon, LinkButton, Lozenge, Person, SectionMessage, ShareBar, Spinner, Stat, TextField } from '../components.jsx';
import { areaKind, firstName, num, pct, personName, plural, sourceLabel } from '../format.js';
import HandoffPlanner from './HandoffPlanner.jsx';

const COVERAGE = {
  uncovered: { label: 'Nobody left', lozenge: 'removed', bold: true, tone: 'danger', hint: 'No active teammate has meaningful context' },
  thin: { label: 'Thin cover', lozenge: 'moved', tone: 'warning', hint: 'Someone knows a little, so expect slowdowns' },
  covered: { label: 'Covered', lozenge: 'success', tone: 'success', hint: 'A teammate can step in' },
};
const SHOWN_BY_DEFAULT = 12;

/** "What if these people are away?" Pick people, see which areas lose their knowledge. */
export default function WhatIfView({ snapshot, selected, onSelect, onOpenArea, onHandoffsChanged }) {
  const { people, areas } = snapshot;
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('');
  const [showAll, setShowAll] = useState(false);

  // Active people, ordered by how many areas rely on them most.
  const candidates = useMemo(
    () =>
      Object.values(people)
        .filter((p) => p.active !== false && p.topExpertIn.length + p.knowsAreas > 0)
        .sort((a, b) => b.topExpertIn.length - a.topExpertIn.length || b.knowsAreas - a.knowsAreas || a.name.localeCompare(b.name)),
    [people],
  );
  const q = filter.trim().toLowerCase();
  const filtered = q ? candidates.filter((p) => p.name.toLowerCase().includes(q)) : candidates;
  // Always keep selected people visible, even when the list is collapsed or filtered.
  const shown = q || showAll ? filtered : [...new Set([...filtered.slice(0, SHOWN_BY_DEFAULT), ...candidates.filter((p) => selected.includes(p.id))])];

  const key = selected.join(',');
  useEffect(() => {
    if (!selected.length) return setResult(null);
    let stale = false;
    setLoading(true);
    setError(null);
    simulate(selected)
      .then((r) => !stale && setResult(r))
      .catch((e) => !stale && setError(String(e.message || e)))
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
  }, [key]);

  const toggle = (id) => onSelect(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const areaById = useMemo(() => Object.fromEntries(areas.map((a) => [a.id, a])), [areas]);
  const names = useMemo(() => Object.fromEntries(areas.map((a) => [a.id, a.name])), [areas]);
  const who = selected.length === 1 ? firstName(people[selected[0]], selected[0]) : `these ${selected.length} people`;

  return (
    <section className="whatif" aria-label="What if someone is away">
      <div className="panel">
        <div className="panel__head">
          <div>
            <h3 className="heading-small">Who might be unavailable?</h3>
            <p className="meta">Parental leave, a new role or a resignation. Pick one or more people to see what would stall.</p>
          </div>
          {candidates.length > SHOWN_BY_DEFAULT && (
            <TextField icon="search" placeholder="Find a person" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Find a person" />
          )}
        </div>
        <div className="chips" role="group" aria-label="People">
          {shown.map((p) => {
            const on = selected.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                className={`chip${on ? ' is-selected' : ''}`}
                onClick={() => toggle(p.id)}
                aria-pressed={on}
                title={p.topExpertIn.length ? `Go-to person for ${plural(p.topExpertIn.length, 'area')}` : `Knows ${plural(p.knowsAreas, 'area')}`}
              >
                <Avatar person={p} id={p.id} size={24} />
                <span>{personName(p, p.id)}</span>
                {p.topExpertIn.length > 0 && <Badge appearance={on ? 'selected' : 'default'}>{p.topExpertIn.length}</Badge>}
                {on && <Icon name="check" />}
              </button>
            );
          })}
          {!q && !showAll && candidates.length > SHOWN_BY_DEFAULT && (
            <Button appearance="subtle" onClick={() => setShowAll(true)}>
              Show all {num(candidates.length)}
            </Button>
          )}
          {q && filtered.length === 0 && <span className="meta">No one called “{filter.trim()}” has worked on a mapped area.</span>}
        </div>
        {selected.length > 0 && (
          <div className="panel__foot">
            <span className="meta">{plural(selected.length, 'person', 'people')} selected</span>
            <LinkButton onClick={() => onSelect([])}>Clear selection</LinkButton>
          </div>
        )}
      </div>

      {!selected.length && (
        <EmptyState
          size="narrow"
          image="people"
          header="Plan for absences before they happen"
          description="Select someone above to see which areas would have nobody left who knows them, and who could step in."
        />
      )}
      {loading && !result && (
        <div className="center">
          <Spinner size="large" />
        </div>
      )}
      {error && (
        <SectionMessage appearance="error" title="Couldn’t simulate this absence">
          <p>Try selecting the people again. ({error})</p>
        </SectionMessage>
      )}

      {result && selected.length > 0 && (
        <div className={loading ? 'is-refreshing' : undefined}>
          <h3 className="heading-small results-title">If {who} {selected.length === 1 ? 'is' : 'are'} away</h3>
          <div className="stats stats--3">
            <Stat lozenge={<Lozenge appearance="removed" isBold>Nobody left</Lozenge>} value={num(result.summary.uncovered)} label="Areas would stall" hint="No active teammate has meaningful context" />
            <Stat lozenge={<Lozenge appearance="moved">Thin cover</Lozenge>} value={num(result.summary.thin)} label="Areas would slow down" hint="Someone knows a little" />
            <Stat lozenge={<Lozenge appearance="success">Covered</Lozenge>} value={num(result.summary.covered)} label="Areas a teammate can cover" hint="Someone else knows it well" />
          </div>

          {result.impacted.length === 0 ? (
            <SectionMessage appearance="success" title={`Nothing depends only on ${who}`}>
              <p>Others already share what they know, so no handoff is needed.</p>
            </SectionMessage>
          ) : (
            <>
              <table className="dt dt--impact">
                <caption className="visually-hidden">Areas affected, most exposed first. Select an area to see who to ask.</caption>
                <thead>
                  <tr>
                    <th scope="col" className="col-area">Area</th>
                    <th scope="col" className="col-coverage">Coverage</th>
                    <th scope="col" className="col-lost">Knowledge unavailable</th>
                    <th scope="col" className="col-backup">Best backup</th>
                  </tr>
                </thead>
                <tbody>
                  {result.impacted.map((i) => {
                    const c = COVERAGE[i.coverage];
                    const area = areaById[i.areaId];
                    return (
                      <tr key={i.areaId} className="dt__row" onClick={() => onOpenArea(i.areaId)}>
                        <td className="col-area">
                          <span className="area-cell">
                            <AreaIcon source={i.source} />
                            <span className="area-cell__text">
                              <LinkButton
                                className="area-cell__name"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenArea(i.areaId);
                                }}
                              >
                                {area?.name || i.name}
                              </LinkButton>
                              <span className="area-cell__sub">{area ? areaKind(area, names) : sourceLabel(i.source)}</span>
                              {snapshot.handoffs?.[i.areaId] && (
                                <HandoffTag handoff={snapshot.handoffs[i.areaId]} onOpen={(h) => openLink(`/browse/${h.key}`)} />
                              )}
                            </span>
                          </span>
                        </td>
                        <td className="col-coverage">
                          <Lozenge appearance={c.lozenge} isBold={c.bold}>{c.label}</Lozenge>
                        </td>
                        <td className="col-lost">
                          <ShareBar share={i.lostShare} tone={c.tone} />
                        </td>
                        <td className="col-backup">
                          {i.backup ? (
                            <Person person={people[i.backup.personId]} id={i.backup.personId} sub={`Knows ${pct(i.backup.share)} of it`} />
                          ) : (
                            <span className="meta">{c.hint}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <HandoffPlanner personIds={selected} people={people} onCreated={onHandoffsChanged} />
            </>
          )}
        </div>
      )}
    </section>
  );
}
