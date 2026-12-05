import React, { useEffect, useState } from 'react';
import { router } from '@forge/bridge';
import { whoKnowsIssue } from '../api.js';
import { Avatar, Icon, Person, SectionMessage, ShareBar, Skeleton } from '../components.jsx';
import { RISK, describeCounts, firstName, pct, personName } from '../format.js';

const ROLE = { assignee: 'Assignee', reporter: 'Reporter', commented: 'Commented' };

/**
 * Compact "Who knows this best?" panel shown on every Jira work item.
 * `radarUrl` links back to the full Knowledge Radar page.
 */
export default function IssuePanel({ issueKey, radarUrl }) {
  const [data, setData] = useState(undefined); // undefined = loading, null = no scan yet
  const [error, setError] = useState(null);

  useEffect(() => {
    whoKnowsIssue(issueKey)
      .then(setData)
      .catch((e) => setError(String(e.message || e)));
  }, [issueKey]);

  const openRadar = (e) => {
    e.preventDefault();
    router.navigate(radarUrl);
  };

  if (error) {
    return (
      <div className="ip">
        <SectionMessage appearance="error" title="Couldn’t load suggestions">
          <p>Refresh the page to try again.</p>
        </SectionMessage>
      </div>
    );
  }
  if (data === undefined) {
    return (
      <div className="ip" aria-busy="true" aria-label="Loading suggestions">
        {[0, 1, 2].map((i) => (
          <div key={i} className="ip-skeleton">
            <Skeleton width={24} height={24} radius="50%" />
            <span>
              <Skeleton width={120} height={12} />
              <Skeleton width={180} height={10} />
            </span>
          </div>
        ))}
      </div>
    );
  }
  if (data === null) {
    return (
      <div className="ip">
        <p className="meta">Knowledge Radar hasn’t mapped this site yet, so it can’t suggest people to ask.</p>
        {radarUrl && (
          <a className="ip-link" href={radarUrl} onClick={openRadar}>
            Run the first scan <Icon name="arrowRight" />
          </a>
        )}
      </div>
    );
  }

  const { ranking, people } = data;
  const areaName = Object.fromEntries(ranking.areas.map((a) => [a.id, a.name]));
  const primary = ranking.areas[0];
  const fragile = primary && (primary.riskLevel === 'critical' || primary.riskLevel === 'high') && primary.top;

  return (
    <div className="ip">
      {fragile && (
        <SectionMessage appearance="warning" className="section-message--compact">
          <p>
            {RISK[primary.riskLevel].label} risk: <strong>{primary.name}</strong> knowledge rests on {personName(people[primary.top.personId], primary.top.personId)} ({pct(primary.top.share)}).
          </p>
        </SectionMessage>
      )}

      <h2 className="ip-title">Best people to ask</h2>
      {ranking.experts.length === 0 ? (
        <p className="meta">
          {ranking.areas.length ? 'Nobody else has hands-on experience in this area yet.' : 'This space doesn’t have enough history yet.'}
        </p>
      ) : (
        <ul className="ip-list">
          {ranking.experts.map((x) => {
            const best = x.via[0];
            return (
              <li key={x.personId}>
                <Person person={people[x.personId]} id={x.personId} sub={people[x.personId]?.teams?.[0]} />
                <div className="ip-why">
                  <ShareBar share={best.share} label={false} width={40} />
                  <span>
                    {pct(best.share)} of {areaName[best.areaId]} · {describeCounts(best.counts, 2)}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {ranking.onThisItem.length > 0 && (
        <>
          <h2 className="ip-title">Already on this work item</h2>
          <ul className="ip-people">
            {ranking.onThisItem.map((p) => {
              const knows = p.knows && p.knows.share >= 0.05 ? p.knows : null;
              return (
                <li key={p.personId} title={knows ? `Knows ${pct(knows.share)} of ${areaName[knows.areaId]}` : 'Little history in this area'}>
                  <Avatar person={people[p.personId]} id={p.personId} size={24} />
                  <span className="truncate">
                    {firstName(people[p.personId], p.personId)}
                    <span className="meta">
                      {' · '}
                      {p.roles.map((r) => ROLE[r]).join(', ')}
                      {knows ? ` · knows ${pct(knows.share)}` : ' · new to this area'}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {radarUrl && (
        <a className="ip-link" href={radarUrl} onClick={openRadar}>
          Open Knowledge Radar <Icon name="arrowRight" />
        </a>
      )}
    </div>
  );
}
