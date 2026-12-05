import React, { useMemo, useState } from 'react';
import { AreaIcon, Avatar, Icon, Person, RiskLozenge, ShareBar, TextField } from '../components.jsx';
import { areaKind, firstName, pct, personName, plural, teamList } from '../format.js';

/**
 * "Who should I ask?" Find an area by name and see the people who understand it best,
 * or pick a person to see what they're the go-to person for.
 */
export default function AskView({ snapshot, onOpenArea }) {
  const { areas, people } = snapshot;
  const [query, setQuery] = useState('');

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
        .sort((a, b) => b.topExpertIn.length - a.topExpertIn.length || b.knowsAreas - a.knowsAreas || a.name.localeCompare(b.name)),
    [people],
  );
  const [personId, setPersonId] = useState(() => directory[0]?.id || null);

  return (
    <section className="ask" aria-label="Who to ask">
      <div className="ask__search">
        <label htmlFor="ask-q" className="heading-small">What do you need help with?</label>
        <p className="meta" id="ask-hint">Search by the name of a Jira space, component or Confluence space.</p>
        <TextField
          id="ask-q"
          icon="search"
          className="textfield--large"
          placeholder="Search areas"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-describedby="ask-hint"
          autoComplete="off"
        />
      </div>

      {query.trim() && matches.length === 0 && (
        <div className="table-empty">
          <h3 className="table-empty__title">No areas match “{query.trim()}”</h3>
          <p className="meta">Try a shorter word, or browse the people below.</p>
        </div>
      )}
      {matches.length > 0 && (
        <ul className="cards" aria-label={`${plural(matches.length, 'matching area')}`}>
          {matches.map((a) => {
            const askable = a.top.filter((t) => people[t.personId]?.active !== false);
            return (
              <li key={a.id}>
                <button type="button" className="card" onClick={() => onOpenArea(a.id)}>
                  <span className="card__head">
                    <AreaIcon source={a.source} />
                    <span className="card__title-wrap">
                      <span className="card__title">{a.name}</span>
                      <span className="meta">{areaKind(a, names)}</span>
                    </span>
                    <RiskLozenge level={a.riskLevel} />
                  </span>
                  {askable.length === 0 ? (
                    <span className="meta">Nobody active has context here. The people who knew it have left.</span>
                  ) : (
                    <span className="mini-experts">
                      {askable.map((t) => (
                        <span key={t.personId} className="mini-experts__row">
                          <Person person={people[t.personId]} id={t.personId} />
                          <ShareBar share={t.share} width={64} />
                        </span>
                      ))}
                    </span>
                  )}
                  <span className="card__foot">
                    See the evidence <Icon name="arrowRight" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {!query.trim() && (
        <div className="directory">
          <div className="directory__list">
            <h3 className="heading-xsmall directory__title">People and what they know</h3>
            <ul aria-label="People" className="directory__items">
              {directory.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className={`dir-row${personId === p.id ? ' is-selected' : ''}`}
                    aria-current={personId === p.id ? 'true' : undefined}
                    onClick={() => setPersonId(p.id)}
                  >
                    <Person
                      person={p}
                      id={p.id}
                      size={32}
                      sub={p.topExpertIn.length ? `Go-to person for ${plural(p.topExpertIn.length, 'area')}` : `Knows ${plural(p.knowsAreas, 'area')}`}
                    />
                    <Icon name="chevronRight" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="directory__detail">{personId && <PersonDetail person={people[personId]} id={personId} known={known} names={names} onOpenArea={onOpenArea} />}</div>
        </div>
      )}
    </section>
  );
}

function PersonDetail({ person, id, known, names, onOpenArea }) {
  const rows = useMemo(
    () =>
      known
        .map((a) => ({ area: a, entry: a.top.find((t) => t.personId === id) }))
        .filter((x) => x.entry)
        .sort((x, y) => y.entry.share - x.entry.share),
    [id, known],
  );
  return (
    <>
      <header className="person-head">
        <Avatar person={person} id={id} size={40} />
        <div>
          <h3 className="heading-small">{personName(person, id)}</h3>
          {person?.teams?.length > 0 && <p className="meta" title={person.teams.join(', ')}>{teamList(person.teams, 3)}</p>}
        </div>
      </header>
      <h4 className="heading-xxsmall">Ask {firstName(person, id)} about</h4>
      {rows.length === 0 ? (
        <p className="meta">{firstName(person, id)} has some context in a few areas, but isn’t among the top three people in any of them.</p>
      ) : (
        <ul className="person-areas">
          {rows.map(({ area, entry }) => (
            <li key={area.id}>
              <button type="button" className="link-row" onClick={() => onOpenArea(area.id)}>
                <AreaIcon source={area.source} />
                <span className="link-row__name">
                  <span className="truncate">{area.name}</span>
                  <span className="meta truncate">{areaKind(area, names)}</span>
                </span>
                <span className="link-row__share" title={`${pct(entry.share)} of this area’s knowledge`}>{pct(entry.share)}</span>
                <RiskLozenge level={area.riskLevel} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
