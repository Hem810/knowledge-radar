import React, { useCallback, useEffect, useState } from 'react';
import { getSnapshot, runScan, openAreaModal } from './api.js';
import { Button, EmptyState, Icon, ProgressBar, RiskLozenge, SectionMessage, Skeleton, Spinner, Stat, Tabs } from './components.jsx';
import { RISK, num, plural, whenLower } from './format.js';
import RadarView from './views/RadarView.jsx';
import AskView from './views/AskView.jsx';
import WhatIfView from './views/WhatIfView.jsx';

const TABS = [
  { id: 'radar', label: 'Risk radar' },
  { id: 'ask', label: 'Who to ask' },
  { id: 'whatif', label: 'What if?' },
];

export default function App() {
  const [snapshot, setSnapshot] = useState(null); // null = never scanned
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [scan, setScan] = useState(null); // progress while a scan runs
  const [tab, setTab] = useState('radar');
  const [absent, setAbsent] = useState([]);

  const load = useCallback(
    () =>
      getSnapshot()
        .then((s) => setSnapshot(s || null))
        .catch((e) => setError(String(e.message || e)))
        .finally(() => setLoading(false)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  const startScan = async () => {
    setError(null);
    try {
      await runScan(setScan);
      await load();
    } catch (e) {
      setError(String(e.message || e));
    } finally {
      setScan(null);
    }
  };

  // Area details open in a Jira modal; its "Simulate absence" button closes it with a request.
  const openArea = (areaId) =>
    openAreaModal(areaId, (payload) => {
      if (payload?.simulate) {
        setAbsent(payload.simulate);
        setTab('whatif');
      }
    });

  if (loading) return <LoadingPage />;

  const stats = snapshot?.stats;
  return (
    <div className="page">
      <header className="page-header">
        <p className="page-header__lead">Who understands which part of the work — and where that knowledge rests on a single person.</p>
        {snapshot && (
          <div className="page-header__actions">
            {!scan && <span className="meta">Updated {whenLower(snapshot.generatedAt)}</span>}
            <Button iconBefore="refresh" onClick={startScan} isLoading={!!scan} disabled={!!scan}>
              {scan ? 'Scanning' : 'Rescan'}
            </Button>
          </div>
        )}
      </header>

      {error && (
        <SectionMessage
          appearance="error"
          title={snapshot ? 'The scan didn’t finish' : 'Knowledge Radar couldn’t load'}
          actions={<Button onClick={startScan}>Try again</Button>}
          className="block"
        >
          <p>Your previous results are unchanged. Check your connection and try again. ({error})</p>
        </SectionMessage>
      )}
      {scan && <ScanProgress scan={scan} />}

      {!snapshot && !scan && (
        <EmptyState
          header="Map who knows what"
          description="Knowledge Radar reads two years of Jira work and the Confluence pages people write, then shows who understands each area and where that knowledge rests on one person. The first scan takes a minute or two."
          primaryAction={<Button appearance="primary" onClick={startScan}>Run first scan</Button>}
        />
      )}

      {snapshot && (
        <>
          <p className="sources">
            Based on {plural(stats.workItems, 'Jira work item')} and {plural(stats.pages, 'Confluence page')} from Teamwork Graph, across{' '}
            {plural(snapshot.areas.length, 'area')}.
          </p>
          <div className="stats" role="list" aria-label="Areas by risk">
            {['critical', 'high', 'medium', 'low'].map((level) => (
              <div role="listitem" key={level}>
                <Stat lozenge={<RiskLozenge level={level} />} value={num(stats[level])} label={RISK[level].stat} hint={RISK[level].hint} />
              </div>
            ))}
          </div>

          <Tabs tabs={TABS} selected={tab} onChange={setTab} label="Knowledge Radar views" />
          <div role="tabpanel" className="tabpanel">
            {tab === 'radar' && <RadarView snapshot={snapshot} onOpenArea={openArea} />}
            {tab === 'ask' && <AskView snapshot={snapshot} onOpenArea={openArea} />}
            {tab === 'whatif' && <WhatIfView snapshot={snapshot} selected={absent} onSelect={setAbsent} onOpenArea={openArea} onHandoffsChanged={load} />}
          </div>
        </>
      )}
    </div>
  );
}

function LoadingPage() {
  return (
    <div className="page" aria-busy="true" aria-label="Loading Knowledge Radar">
      <div className="page-header">
        <Skeleton width="min(520px, 70%)" height={20} />
      </div>
      <div className="stats">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="stat">
            <Skeleton width={56} height={20} />
            <Skeleton width={40} height={28} />
            <Skeleton width="70%" height={12} />
          </div>
        ))}
      </div>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="skeleton-row">
          <Skeleton width={24} height={24} radius="var(--r-s)" />
          <Skeleton width="30%" height={14} />
          <Skeleton width="15%" height={14} />
          <Skeleton width="20%" height={14} />
        </div>
      ))}
    </div>
  );
}

/** Three steps with a determinate bar, so a long scan never looks stuck. */
function ScanProgress({ scan }) {
  const jira = scan.spacesTotal ? scan.spacesDone / scan.spacesTotal : 0;
  const graph = scan.peopleTotal ? scan.peopleDone / scan.peopleTotal : 0;
  const value = { starting: 0.02, jira: 0.05 + jira * 0.6, graph: 0.65 + graph * 0.3, scoring: 0.96, done: 1 }[scan.phase] ?? 0;
  const steps = [
    {
      id: 'jira',
      label: 'Reading Jira work items',
      detail: scan.spacesTotal ? `Space ${Math.min(scan.spacesDone + 1, scan.spacesTotal)} of ${scan.spacesTotal} · ${plural(scan.workItems, 'work item')}` : '',
    },
    {
      id: 'graph',
      label: 'Asking Teamwork Graph what people wrote',
      detail: scan.peopleTotal ? `${scan.peopleDone} of ${plural(scan.peopleTotal, 'person', 'people')} · ${plural(scan.pages, 'page')}` : '',
    },
    { id: 'scoring', label: 'Scoring knowledge in each area', detail: '' },
  ];
  const order = ['starting', 'jira', 'graph', 'scoring', 'done'];
  const at = order.indexOf(scan.phase);
  return (
    <section className="scan" aria-live="polite">
      <div className="scan__head">
        <h2 className="scan__title">Scanning your site</h2>
        <span className="meta">Keep this page open until it finishes. It usually takes a minute or two.</span>
      </div>
      <ProgressBar value={value} label="Scan progress" />
      <ol className="scan__steps">
        {steps.map((s) => {
          const i = order.indexOf(s.id);
          const state = i < at ? 'done' : i === at ? 'active' : 'todo';
          return (
            <li key={s.id} className={`scan__step scan__step--${state}`}>
              <span className="scan__marker">{state === 'done' ? <Icon name="check" /> : state === 'active' ? <Spinner size="small" /> : null}</span>
              <span>
                {s.label}
                {state === 'active' && s.detail && <span className="meta"> · {s.detail}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
