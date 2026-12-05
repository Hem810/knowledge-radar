import React, { useMemo, useState } from 'react';
import { Person, ShareBar, SourceIcon, RiskLozenge } from '../components.jsx';
import { pct, personName } from '../format.js';

/**
 * "Who should I ask?" — find an area by name and see the people who understand it best,
 * or pick a person to see what they're the go-to for.
 */
export default function AskView({ snapshot, onOpenArea }) {
  const { areas, people } = snapshot;
  const [query, setQuery] = useState('');
  const [personId, setPersonId] = useState(null);

  const known = useMemo(() => areas.filter((a) => a.riskLevel !== 'insufficient'), [areas]);
  const names = useMemo(() => Object.fromEntries(areas.map((a) => [a.id, a.name])), [areas]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return known
      .filter((a) => a.name.toLowerCase().includes(q) || (a.parentId && names[a.parentId]?.toLowerCase().includes(q)))
      .slice(0, 12);
  }, [known, query, names]);

  const directory = useMemo(
    () =>
      Object.values(people)
        .filter((p) => p.active !== false && (p.topExpertIn.length || p.knowsAreas))
        .sort((a, b) => b.topExpertIn.length - a.topExpertIn.length || b.knowsAreas - a.knowsAreas),
    [people],
  );

  const personAreas = useMemo(() => {
    if (!personId) return [];
    return known
      .map((a) => ({ area: a, entry: a.top.find((t) => t.personId === personId) }))
      .filter((x) => x.entry)
      .sort((x, y) => y.entry.share - x.entry.share);
  }, [personId, known]);

  return (
    <section className="ask">
      <div className="ask__search">
        <label htmlFor="ask-q" className="section-title">What do you need help with?</label>
        <input
          id="ask-q"
          className="input input--large"
          placeholder="Try “Infrastructure”, “Mobile”, “HR”, “Security”…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>

      {query && matches.length === 0 && <p className="muted center-text">No area matches “{query}”.</p>}
      {matches.length > 0 && (
        <div className="cards">
          {matches.map((a) => {
            const askable = a.top.filter((t) => people[t.personId]?.active !== false);
            return (
              <button key={a.id} className="card" onClick={() => onOpenArea(a.id)}>
                <div className="card__head">
                  <SourceIcon source={a.source} />
                  <span className="card__title">{a.name}</span>
                  {a.parentId && <span className="muted small">in {names[a.parentId]}</span>}
                </div>
                {askable.length === 0 ? (
                  <p className="muted small">Nobody active has context here — the people who knew it have left.</p>
                ) : (
                  <ol className="mini-experts">
                    {askable.map((t) => (
                      <li key={t.personId}>
                        <Person person={people[t.personId]} id={t.personId} size={24} />
                        <ShareBar share={t.share} />
                      </li>
                    ))}
                  </ol>
                )}
                <span className="card__foot">See evidence →</span>
              </button>
            );
          })}
        </div>
      )}

      {!query && (
        <div className="directory">
          <div className="directory__list">
            <h3 className="section-title">People and what they know</h3>
            {directory.map((p) => (
              <button key={p.id} className={`dir-row${personId === p.id ? ' is-active' : ''}`} onClick={() => setPersonId(p.id)}>
                <Person
                  person={p}
                  id={p.id}
                  sub={p.topExpertIn.length ? `Go-to person for ${p.topExpertIn.length} area${p.topExpertIn.length === 1 ? '' : 's'}` : `Knows ${p.knowsAreas} area${p.knowsAreas === 1 ? '' : 's'}`}
                />
              </button>
            ))}
          </div>
          <div className="directory__detail">
            {!personId && <p className="muted center-text">Pick a person to see the areas they understand best.</p>}
            {personId && (
              <>
                <h3 className="section-title">Ask {personName(people[personId], personId).split(' ')[0]} about…</h3>
                {people[personId]?.teams?.length > 0 && <p className="muted small">Member of {people[personId].teams.join(', ')}</p>}
                <ul className="person-areas">
                  {personAreas.map(({ area, entry }) => (
                    <li key={area.id}>
                      <button className="link-row" onClick={() => onOpenArea(area.id)}>
                        <SourceIcon source={area.source} />
                        <span className="link-row__name">
                          {area.name}
                          {area.parentId && <span className="muted small"> · {names[area.parentId]}</span>}
                        </span>
                        <span className="small">{pct(entry.share)}</span>
                        <RiskLozenge level={area.riskLevel} />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
