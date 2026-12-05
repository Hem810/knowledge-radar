import React, { useEffect, useState } from 'react';
import { view } from '@forge/bridge';
import { getArea, openLink } from '../api.js';
import { Person, RiskLozenge, ShareBar, SourceIcon, Spinner, Button } from '../components.jsx';
import { describeCounts, ago, pct, personName, sourceLabel } from '../format.js';

/**
 * Detail for one area, shown inside a Jira modal: why it's risky, and who to ask about it
 * (with the evidence behind each name).
 */
export default function AreaDetail({ areaId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getArea(areaId)
      .then((d) => (d ? setData(d) : setError('This area is no longer available.')))
      .catch((e) => setError(String(e.message || e)));
  }, [areaId]);

  if (error) return <div className="modal-body"><p className="error">{error}</p></div>;
  if (!data) return <div className="modal-body center"><Spinner size={24} /></div>;

  const { area, people } = data;
  const top = area.experts[0];
  const topPerson = top && people[top.personId];
  const activeExperts = area.experts.filter((e) => people[e.personId]?.active !== false);

  return (
    <div className="modal-body">
      <header className="modal-head">
        <div>
          <div className="eyebrow">
            <SourceIcon source={area.source} /> {sourceLabel(area.source)}
            {area.parentId && <> · component</>}
          </div>
          <h2 className="modal-title">{area.name}</h2>
        </div>
        <button className="icon-btn" onClick={() => view.close()} aria-label="Close">×</button>
      </header>

      <div className={`callout callout--${area.riskLevel}`}>
        <RiskLozenge level={area.riskLevel} />
        <ul>
          {area.riskReasons.map((r) => <li key={r}>{r}</li>)}
        </ul>
      </div>

      <div className="facts">
        <div><strong>{area.busFactor}</strong><span>bus factor</span></div>
        <div><strong>{area.knowledgeableCount}</strong><span>people know it well</span></div>
        <div><strong>{area.itemCount}</strong><span>{area.source === 'confluence' ? 'pages' : 'work items'}</span></div>
        <div><strong>{ago(area.lastActivity)}</strong><span>last activity</span></div>
      </div>

      <h3 className="section-title">Who to ask</h3>
      <p className="muted small">Ranked by hands-on work in this area, weighted toward recent activity.</p>
      <ol className="experts">
        {area.experts.map((e, i) => {
          const person = people[e.personId];
          const departed = person?.active === false;
          return (
            <li key={e.personId} className={`expert${departed ? ' expert--departed' : ''}`}>
              <span className="expert__rank">{i + 1}</span>
              <div className="expert__body">
                <div className="expert__top">
                  <Person person={person} id={e.personId} sub={person?.teams?.length ? person.teams.slice(0, 2).join(', ') : undefined} />
                  <ShareBar share={e.share} tone={departed ? 'none' : 'brand'} />
                </div>
                <div className="expert__evidence">
                  {describeCounts(e.counts)} · active {ago(e.lastActive)}
                </div>
                {e.topItems.length > 0 && (
                  <ul className="expert__items">
                    {e.topItems.map((it) => (
                      <li key={it.id}>
                        <a href="#" onClick={(ev) => { ev.preventDefault(); openLink(it.url); }}>
                          {it.kind === 'issue' ? <span className="key">{it.id}</span> : null}
                          {it.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {top && topPerson?.active !== false && (
        <footer className="modal-foot">
          {activeExperts.length < 2 && (
            <span className="muted small">Only one active person knows this — {pct(top.share)} rests on {personName(topPerson, top.personId).split(' ')[0]}.</span>
          )}
          <Button appearance="primary" onClick={() => view.close({ simulate: [top.personId] })}>
            What if {personName(topPerson, top.personId).split(' ')[0]} is away?
          </Button>
        </footer>
      )}
    </div>
  );
}
