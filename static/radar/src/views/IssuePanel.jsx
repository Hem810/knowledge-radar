import React, { useEffect, useState } from 'react';
import { router } from '@forge/bridge';
import { whoKnowsIssue } from '../api.js';
import { Avatar, Person, ShareBar, Spinner } from '../components.jsx';
import { describeCounts, pct, personName } from '../format.js';

const ROLE = { assignee: 'assignee', reporter: 'reporter', commented: 'commented' };

/**
 * Compact "Who knows this best?" panel shown on every Jira work item.
 * `radarUrl` links back to the full Knowledge Radar page.
 */
export default function IssuePanel({ issueKey, radarUrl }) {
  const [data, setData] = useState(undefined); // undefined = loading, null = no scan yet
  const [error, setError] = useState(null);

  useEffect(() => {
    whoKnowsIssue(issueKey).then(setData).catch((e) => setError(String(e.message || e)));
  }, [issueKey]);

  if (error) return <div className="ip"><p className="error small">{error}</p></div>;
  if (data === undefined) return <div className="ip center"><Spinner /></div>;
  if (data === null) {
    return (
      <div className="ip">
        <p className="muted small">
          Knowledge Radar hasn’t mapped this site yet.{' '}
          {radarUrl && <a href="#" onClick={(e) => { e.preventDefault(); router.navigate(radarUrl); }}>Run the first scan</a>}
        </p>
      </div>
    );
  }

  const { ranking, people } = data;
  const areaName = Object.fromEntries(ranking.areas.map((a) => [a.id, a.name]));
  const primary = ranking.areas[0];
  const fragile = primary && ['critical', 'high'].includes(primary.riskLevel) && primary.top;

  return (
    <div className="ip">
      {fragile && (
        <div className={`ip-alert ip-alert--${primary.riskLevel}`}>
          <strong>{primary.name}</strong> knowledge rests on{' '}
          {personName(people[primary.top.personId], primary.top.personId)} ({pct(primary.top.share)}).
        </div>
      )}

      <h4 className="ip-title">Best people to ask</h4>
      {ranking.experts.length === 0 && (
        <p className="muted small">
          {ranking.areas.length ? 'Nobody else has hands-on experience here yet.' : 'This space has too little history to say.'}
        </p>
      )}
      <ul className="ip-list">
        {ranking.experts.map((x) => {
          const best = x.via[0];
          return (
            <li key={x.personId}>
              <Person person={people[x.personId]} id={x.personId} size={24} sub={people[x.personId]?.teams?.[0]} />
              <div className="ip-why">
                <ShareBar share={best.share} label={false} />
                <span>
                  {pct(best.share)} of {areaName[best.areaId]} · {describeCounts(best.counts, 2)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      {ranking.onThisItem.length > 0 && (
        <>
          <h4 className="ip-title">Already on this work item</h4>
          <ul className="ip-chips">
            {ranking.onThisItem.map((p) => (
              <li key={p.personId} title={p.knows ? `Knows ${pct(p.knows.share)} of ${areaName[p.knows.areaId]}` : 'New to this area'}>
                <Avatar person={people[p.personId]} id={p.personId} size={20} />
                <span>
                  {personName(people[p.personId], p.personId).split(' ')[0]}
                  <span className="muted"> · {p.roles.map((r) => ROLE[r]).join(', ')}{p.knows ? '' : ' · new here'}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {radarUrl && (
        <a className="ip-foot small" href="#" onClick={(e) => { e.preventDefault(); router.navigate(radarUrl); }}>
          Open Knowledge Radar →
        </a>
      )}
    </div>
  );
}
