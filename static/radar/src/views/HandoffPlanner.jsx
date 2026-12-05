import React, { useEffect, useMemo, useState } from 'react';
import { getHandoffPlan, createHandoffTasks, openLink } from '../api.js';
import { Avatar, Button, Spinner, SourceIcon } from '../components.jsx';
import { pct, personName } from '../format.js';

/**
 * Turns a "what if" result into Jira work items: one knowledge-handoff task per exposed
 * area, assigned to the person who holds the knowledge and naming the best backup.
 */
export default function HandoffPlanner({ personIds, people, onCreated }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [projectKey, setProjectKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // Reset whenever the selection of people changes.
  useEffect(() => {
    setOpen(false);
    setData(null);
    setResult(null);
    setError(null);
  }, [personIds.join(',')]);

  const load = async () => {
    setOpen(true);
    setError(null);
    try {
      const d = await getHandoffPlan(personIds);
      setData(d);
      setPicked(new Set(d.plan.tasks.filter((t) => t.coverage !== 'covered').map((t) => t.areaId)));
      setProjectKey(suggestProject(d));
    } catch (e) {
      setError(String(e.message || e));
    }
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await createHandoffTasks({ personIds, areaIds: [...picked], projectKey });
      setResult(r);
      onCreated?.();
    } catch (e) {
      setError(String(e.message || e));
    } finally {
      setBusy(false);
    }
  };

  const tasks = data?.plan?.tasks || [];
  const nameOf = useMemo(() => Object.fromEntries(tasks.map((t) => [t.areaId, t.areaName])), [tasks]);

  if (!open) {
    return (
      <div className="handoff-cta">
        <div>
          <strong>Make a plan before it’s a problem.</strong>
          <span className="muted"> Create a knowledge-handoff task in Jira for each exposed area.</span>
        </div>
        <Button appearance="primary" onClick={load}>Plan handoffs</Button>
      </div>
    );
  }

  return (
    <div className="panel handoff">
      <h3 className="section-title">Knowledge handoff plan</h3>
      {error && <div className="banner banner--error">{error}</div>}
      {!data && !error && <div className="center"><Spinner size={20} /></div>}

      {data && !result && (
        <>
          {tasks.length === 0 ? (
            <p className="muted">Nothing needs a handoff — the rest of the team already shares this knowledge.</p>
          ) : (
            <>
              <p className="muted small">Each task is assigned to the person who holds the knowledge and names who should learn it.</p>
              <ul className="handoff__list">
                {tasks.map((t) => (
                  <li key={t.areaId}>
                    <label>
                      <input
                        type="checkbox"
                        checked={picked.has(t.areaId)}
                        onChange={(e) => {
                          const next = new Set(picked);
                          e.target.checked ? next.add(t.areaId) : next.delete(t.areaId);
                          setPicked(next);
                        }}
                      />
                      <SourceIcon source={t.source} />
                      <span className="handoff__area">
                        {t.areaName}
                        {t.parentName && <span className="muted small"> · {t.parentName}</span>}
                      </span>
                      <span className="handoff__flow">
                        <Avatar person={people[t.holderId]} id={t.holderId} size={20} />
                        <span className="small">{personName(people[t.holderId], t.holderId).split(' ')[0]} ({pct(t.holderShare)})</span>
                        <span aria-hidden="true">→</span>
                        {t.backupId ? (
                          <>
                            <Avatar person={people[t.backupId]} id={t.backupId} size={20} />
                            <span className="small">{personName(people[t.backupId], t.backupId).split(' ')[0]}</span>
                          </>
                        ) : (
                          <span className="small muted">backup needed</span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="handoff__foot">
                <label className="small">
                  Create in{' '}
                  <select className="select" value={projectKey} onChange={(e) => setProjectKey(e.target.value)}>
                    {data.projects.map((p) => (
                      <option key={p.key} value={p.key}>{p.name} ({p.key})</option>
                    ))}
                  </select>
                </label>
                <Button appearance="primary" onClick={create} disabled={busy || picked.size === 0 || !projectKey}>
                  {busy ? <><Spinner /> Creating…</> : `Create ${picked.size} task${picked.size === 1 ? '' : 's'}`}
                </Button>
              </div>
              {data.projects.length === 0 && <p className="error small">You can’t create work items in any Jira space.</p>}
            </>
          )}
        </>
      )}

      {result && (
        <div className="handoff__done">
          {result.created.length > 0 && (
            <p>
              ✓ Created {result.created.length} handoff task{result.created.length === 1 ? '' : 's'}:{' '}
              {result.created.map((c, i) => (
                <span key={c.key}>
                  {i > 0 && ', '}
                  <a href="#" onClick={(e) => { e.preventDefault(); openLink(c.url); }}>{c.key}</a>
                  <span className="muted"> ({nameOf[c.areaId]})</span>
                </span>
              ))}
            </p>
          )}
          {result.skipped.length > 0 && (
            <p className="muted small">
              Already in progress: {result.skipped.map((s) => `${s.key} (${nameOf[s.areaId]})`).join(', ')}
            </p>
          )}
          {result.failed.length > 0 && (
            <p className="error small">Could not create: {result.failed.map((f) => `${nameOf[f.areaId]} — ${f.error}`).join('; ')}</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Default target: the Jira space most of the exposed areas belong to, if the user can create there. */
function suggestProject({ plan, projects }) {
  const keys = new Set(projects.map((p) => p.key));
  const counts = {};
  for (const t of plan.tasks) {
    const key = t.areaId.startsWith('jira:') ? t.areaId.slice(5).split('/')[0] : null;
    if (key && keys.has(key)) counts[key] = (counts[key] || 0) + 1;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : projects[0]?.key || '';
}
