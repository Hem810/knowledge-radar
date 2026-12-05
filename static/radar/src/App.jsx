import React, { useCallback, useEffect, useState } from 'react';
import { getSnapshot, runScan, openAreaModal } from './api.js';
import { Button, Empty, Spinner, Stat } from './components.jsx';
import { ago } from './format.js';
import RadarView from './views/RadarView.jsx';
import AskView from './views/AskView.jsx';
import WhatIfView from './views/WhatIfView.jsx';

const TABS = [
  { id: 'radar', label: 'Risk radar' },
  { id: 'ask', label: 'Who to ask' },
  { id: 'whatif', label: 'What if…?' },
];

export default function App() {
  const [snapshot, setSnapshot] = useState(null); // null = never scanned
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [scan, setScan] = useState(null); // progress while a scan runs
  const [tab, setTab] = useState('radar');
  const [absent, setAbsent] = useState([]);

  // A resolver returning null arrives here as undefined, so normalise it.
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
      setError(`Scan failed: ${e.message || e}`);
    } finally {
      setScan(null);
    }
  };

  // Area details open in a Jira modal; its "What if … is away?" button closes it with a request.
  const openArea = (areaId) =>
    openAreaModal(areaId, (payload) => {
      if (payload?.simulate) {
        setAbsent(payload.simulate);
        setTab('whatif');
      }
    });

  if (loading) {
    return <div className="center page"><Spinner size={28} /></div>;
  }

  return (
    <div className="page">
      <header className="header">
        <p className="header__sub">
          Who understands which part of the work — and where that knowledge rests on a single person.
        </p>
        <div className="header__actions">
          {snapshot && !scan && <span className="muted small">Updated {ago(snapshot.generatedAt)}</span>}
          <Button appearance={snapshot ? 'default' : 'primary'} onClick={startScan} disabled={!!scan}>
            {scan ? <><Spinner /> Scanning…</> : snapshot ? 'Rescan' : 'Run first scan'}
          </Button>
        </div>
      </header>

      {error && <div className="banner banner--error">{error}</div>}
      {scan && <ScanProgress scan={scan} />}

      {snapshot === null && !scan && (
        <Empty
          title="Map who knows what"
          action={<Button appearance="primary" onClick={startScan}>Run first scan</Button>}
        >
          Knowledge Radar reads the last two years of Jira work and, through Atlassian’s Teamwork Graph, the
          Confluence pages people write. It works out who understands each space and component — and flags
          areas where that understanding rests on one person, or has already left. The first scan takes a
          minute or two.
        </Empty>
      )}

      {snapshot && (
        <>
          <div className="stats">
            <Stat value={snapshot.stats.critical} label="critical areas" tone="critical" onClick={() => setTab('radar')} />
            <Stat value={snapshot.stats.high} label="high-risk areas" tone="high" onClick={() => setTab('radar')} />
            <Stat value={snapshot.stats.medium + snapshot.stats.low} label="areas with shared knowledge" tone="low" />
            <Stat value={snapshot.stats.workItems.toLocaleString()} label="work items analysed" />
            <Stat value={snapshot.stats.pages.toLocaleString()} label="pages via Teamwork Graph" />
          </div>

          <nav className="tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'is-active' : ''} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>

          {tab === 'radar' && <RadarView snapshot={snapshot} onOpenArea={openArea} />}
          {tab === 'ask' && <AskView snapshot={snapshot} onOpenArea={openArea} />}
          {tab === 'whatif' && <WhatIfView snapshot={snapshot} selected={absent} onSelect={setAbsent} onOpenArea={openArea} onHandoffsChanged={load} />}
        </>
      )}

    </div>
  );
}

function ScanProgress({ scan }) {
  const steps = [
    {
      id: 'jira',
      label: `Reading Jira work items${scan.spacesTotal ? ` · space ${Math.min(scan.spacesDone + 1, scan.spacesTotal)}/${scan.spacesTotal}` : ''}${scan.workItems ? ` · ${scan.workItems.toLocaleString()} items` : ''}`,
    },
    { id: 'graph', label: `Asking Teamwork Graph about people${scan.peopleTotal ? ` · ${scan.peopleDone}/${scan.peopleTotal}` : ''}${scan.pages ? ` · ${scan.pages} pages` : ''}` },
    { id: 'scoring', label: 'Scoring knowledge per area' },
  ];
  const order = ['starting', 'jira', 'graph', 'scoring', 'done'];
  const at = order.indexOf(scan.phase);
  return (
    <ol className="progress">
      {steps.map((s) => {
        const i = order.indexOf(s.id);
        const state = i < at ? 'done' : i === at ? 'active' : 'todo';
        return (
          <li key={s.id} className={`progress__step progress__step--${state}`}>
            <span className="progress__dot">{state === 'done' ? '✓' : state === 'active' ? <Spinner size={12} /> : ''}</span>
            {s.label}
          </li>
        );
      })}
    </ol>
  );
}
