import React, { useEffect, useMemo, useState } from 'react';
import { simulate } from '../api.js';
import { Person, Avatar, Stat, Spinner, SourceIcon, ShareBar } from '../components.jsx';
import { pct, personName, sourceLabel } from '../format.js';
import HandoffPlanner from './HandoffPlanner.jsx';

const COVERAGE = {
  uncovered: { label: 'Nobody left', tone: 'critical', hint: 'No active teammate has meaningful context.' },
  thin: { label: 'Thin cover', tone: 'high', hint: 'Someone knows a little — expect slowdowns.' },
  covered: { label: 'Covered', tone: 'low', hint: 'A teammate can step in.' },
};

/** "What if these people are away?" — pick people, see which areas lose their knowledge. */
export default function WhatIfView({ snapshot, selected, onSelect, onOpenArea, onHandoffsChanged }) {
  const { people, areas } = snapshot;
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  // Active people, ordered by how many areas rely on them most.
  const candidates = useMemo(() => {
    return Object.values(people)
      .filter((p) => p.active !== false && p.topExpertIn.length + p.knowsAreas > 0)
      .sort((a, b) => b.topExpertIn.length - a.topExpertIn.length || b.knowsAreas - a.knowsAreas);
  }, [people]);

  useEffect(() => {
    if (!selected.length) return setResult(null);
    setLoading(true);
    simulate(selected)
      .then(setResult)
      .finally(() => setLoading(false));
  }, [selected.join(',')]);

  const toggle = (id) => onSelect(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const areaName = (id) => areas.find((a) => a.id === id)?.name || id;

  return (
    <section className="whatif">
      <div className="panel">
        <h3 className="section-title">Who might be unavailable?</h3>
        <p className="muted small">Parental leave, a new role, a resignation — pick one or more people.</p>
        <div className="chips">
          {candidates.map((p) => (
            <button key={p.id} className={`chip${selected.includes(p.id) ? ' chip--on' : ''}`} onClick={() => toggle(p.id)} aria-pressed={selected.includes(p.id)}>
              <Avatar person={p} id={p.id} size={22} />
              <span>{personName(p, p.id)}</span>
              {p.topExpertIn.length > 0 && <span className="chip__count" title="Areas where they are the go-to person">{p.topExpertIn.length}</span>}
            </button>
          ))}
        </div>
      </div>

      {!selected.length && <p className="muted center-text">Select someone above to see what would stall without them.</p>}
      {loading && <div className="center"><Spinner size={24} /></div>}

      {result && !loading && (
        <>
          <div className="stats">
            <Stat value={result.summary.uncovered} label="areas with nobody left who knows them" tone="critical" />
            <Stat value={result.summary.thin} label="areas with thin cover" tone="high" />
            <Stat value={result.summary.covered} label="areas a teammate can cover" tone="low" />
          </div>
          {result.impacted.length === 0 && <p className="muted center-text">Nothing significant depends only on {selected.length > 1 ? 'these people' : 'this person'}. 🎉</p>}
          <div className="impact-list">
            {result.impacted.map((i) => {
              const c = COVERAGE[i.coverage];
              return (
                <button key={i.areaId} className={`impact impact--${c.tone}`} onClick={() => onOpenArea(i.areaId)}>
                  <span className={`lozenge lozenge--${c.tone}`}>{c.label}</span>
                  <span className="impact__area">
                    <SourceIcon source={i.source} />
                    <span>
                      {areaName(i.areaId)}
                      <span className="area-cell__sub">{sourceLabel(i.source)}</span>
                    </span>
                  </span>
                  <span className="impact__lost">
                    <ShareBar share={i.lostShare} tone={c.tone} label={false} />
                    <span className="small">{pct(i.lostShare)} of the knowledge unavailable</span>
                  </span>
                  <span className="impact__backup">
                    {i.backup ? (
                      <Person person={people[i.backup.personId]} id={i.backup.personId} sub={`best backup · knows ${pct(i.backup.share)}`} size={24} />
                    ) : (
                      <span className="muted small">{c.hint}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {result.impacted.length > 0 && <HandoffPlanner personIds={selected} people={people} onCreated={onHandoffsChanged} />}
        </>
      )}
    </section>
  );
}
