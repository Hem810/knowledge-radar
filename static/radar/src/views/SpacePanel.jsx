import React, { useEffect, useState } from 'react';
import { router } from '@forge/bridge';
import { whoKnowsSpace } from '../api.js';
import { AreaIcon, Icon, Person, RiskLozenge, SectionMessage, ShareBar, Skeleton } from '../components.jsx';
import { RISK, describeCounts, pct, personName, teamList } from '../format.js';

/**
 * "Who knows this space?" — opened from the byline of a Confluence page. Shows the people who
 * understand the page's space best (and any Jira space that is clearly the same team's work).
 */
export default function SpacePanel({ spaceKey, radarUrl }) {
  const [data, setData] = useState(undefined); // undefined = loading
  const [error, setError] = useState(null);

  useEffect(() => {
    whoKnowsSpace(spaceKey)
      .then((d) => setData(d || { scanned: false, ranking: null }))
      .catch((e) => setError(String(e.message || e)));
  }, [spaceKey]);

  const openRadar = (e) => {
    e.preventDefault();
    router.navigate(radarUrl);
  };
  const radarLink = (label) =>
    radarUrl && (
      <a className="ip-link" href={radarUrl} onClick={openRadar}>
        {label} <Icon name="arrowRight" />
      </a>
    );

  if (error) {
    return (
      <div className="ip sp">
        <SectionMessage appearance="error" title="Couldn’t load suggestions">
          <p>Close this and try again.</p>
        </SectionMessage>
      </div>
    );
  }
  if (data === undefined) {
    return (
      <div className="ip sp" aria-busy="true" aria-label="Loading suggestions">
        <Skeleton width={180} height={20} />
        {[0, 1, 2].map((i) => (
          <div key={i} className="ip-skeleton">
            <Skeleton width={24} height={24} radius="50%" />
            <span>
              <Skeleton width={140} height={12} />
              <Skeleton width={220} height={10} />
            </span>
          </div>
        ))}
      </div>
    );
  }
  if (!data.scanned) {
    return (
      <div className="ip sp">
        <h2 className="sp-title">Who knows this space?</h2>
        <p className="meta">Knowledge Radar hasn’t mapped this site yet. Run the first scan from Jira to see who to ask here.</p>
        {radarLink('Open Knowledge Radar')}
      </div>
    );
  }
  if (!data.ranking) {
    return (
      <div className="ip sp">
        <h2 className="sp-title">Who knows this space?</h2>
        <p className="meta">This space isn’t in the latest scan yet. Knowledge Radar maps spaces where people have written pages; rescan to include new ones.</p>
        {radarLink('Open Knowledge Radar')}
      </div>
    );
  }

  const { ranking, people } = data;
  const { space, related, experts } = ranking;
  const names = Object.fromEntries([space, ...related].map((a) => [a.id, a.name]));
  const fragile = (space.riskLevel === 'critical' || space.riskLevel === 'high') && space.top;

  return (
    <div className="ip sp">
      <header className="sp-head">
        <AreaIcon source="confluence" />
        <div>
          <h2 className="sp-title">{space.name}</h2>
          <span className="meta">Confluence space</span>
        </div>
        <RiskLozenge level={space.riskLevel} />
      </header>

      {fragile && (
        <SectionMessage appearance={RISK[space.riskLevel].message} className="section-message--compact">
          <p>
            {RISK[space.riskLevel].label} risk: {pct(space.top.share)} of what’s written here comes from{' '}
            {personName(people[space.top.personId], space.top.personId)}.
          </p>
        </SectionMessage>
      )}

      <h3 className="ip-title">Best people to ask</h3>
      {experts.length === 0 ? (
        <p className="meta">Nobody else has written much here yet.</p>
      ) : (
        <ul className="ip-list">
          {experts.map((x) => {
            const best = x.via[0];
            return (
              <li key={x.personId}>
                <Person person={people[x.personId]} id={x.personId} sub={teamList(people[x.personId]?.teams, 1)} />
                <div className="ip-why">
                  <ShareBar share={best.share} label={false} width={40} />
                  <span>
                    {pct(best.share)} of {names[best.areaId]} · {describeCounts(best.counts, 2)}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {related.length > 0 && (
        <>
          <h3 className="ip-title">The same team’s work in Jira</h3>
          <ul className="sp-related">
            {related.map((r) => (
              <li key={r.id}>
                <AreaIcon source="jira" size={20} />
                <span className="truncate">
                  {r.name}
                  {r.top && (
                    <span className="meta">
                      {' · '}
                      {personName(people[r.top.personId], r.top.personId)} holds {pct(r.top.share)}
                    </span>
                  )}
                </span>
                <RiskLozenge level={r.riskLevel} />
              </li>
            ))}
          </ul>
        </>
      )}

      {radarLink('See every area in Knowledge Radar')}
    </div>
  );
}
