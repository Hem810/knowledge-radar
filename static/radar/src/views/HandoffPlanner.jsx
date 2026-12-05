import React, { useEffect, useMemo, useState } from 'react';
import { getHandoffPlan, createHandoffTasks, openLink } from '../api.js';
import { AreaIcon, Avatar, Button, Icon, SectionMessage, Select, Spinner } from '../components.jsx';
import { firstName, pct, plural } from '../format.js';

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

  // Start over whenever the selection of people changes.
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
  const toggle = (areaId, on) => {
    const next = new Set(picked);
    on ? next.add(areaId) : next.delete(areaId);
    setPicked(next);
  };

  if (!open) {
    return (
      <SectionMessage
        appearance="discovery"
        title="Plan the handoff before it’s a problem"
        actions={<Button appearance="primary" onClick={load}>Plan handoffs</Button>}
        className="handoff-cta"
      >
        <p>Create a knowledge-handoff work item in Jira for each exposed area, assigned to the person who holds the knowledge and naming who should learn it.</p>
      </SectionMessage>
    );
  }

  return (
    <section className="panel handoff" aria-labelledby="handoff-title">
      <h3 id="handoff-title" className="heading-small">Knowledge handoff plan</h3>
      {error && (
        <SectionMessage appearance="error" title="Something went wrong" className="block">
          <p>
            Nothing was changed in Jira. Try again in a moment. ({error})
          </p>
        </SectionMessage>
      )}
      {!data && !error && (
        <div className="center">
          <Spinner />
        </div>
      )}

      {data && !result && (
        tasks.length === 0 ? (
          <p className="meta">Nothing needs a handoff. The rest of the team already shares this knowledge.</p>
        ) : (
          <>
            <p className="meta">Each work item is assigned to the person who holds the knowledge, and names who should learn it.</p>
            <ul className="handoff__list">
              {tasks.map((t) => (
                <li key={t.areaId}>
                  <label className="handoff__row">
                    <input type="checkbox" className="checkbox" checked={picked.has(t.areaId)} onChange={(e) => toggle(t.areaId, e.target.checked)} />
                    <AreaIcon source={t.source} />
                    <span className="handoff__area">
                      <span className="truncate">{t.areaName}</span>
                      {t.parentName && <span className="meta truncate">Component in {t.parentName}</span>}
                    </span>
                    <span className="handoff__flow">
                      <Avatar person={people[t.holderId]} id={t.holderId} size={24} />
                      <span>
                        {firstName(people[t.holderId], t.holderId)} <span className="meta">({pct(t.holderShare)})</span>
                      </span>
                      <Icon name="arrowRight" label="hands off to" />
                      {t.backupId ? (
                        <>
                          <Avatar person={people[t.backupId]} id={t.backupId} size={24} />
                          <span>{firstName(people[t.backupId], t.backupId)}</span>
                        </>
                      ) : (
                        <span className="meta">Backup needed</span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {data.projects.length === 0 ? (
              <SectionMessage appearance="warning" title="You can’t create work items here">
                <p>You don’t have permission to create work items in any Jira space. Ask a Jira admin for the Create work items permission.</p>
              </SectionMessage>
            ) : (
              <div className="handoff__foot">
                <label className="field-inline">
                  <span className="field-label">Create in</span>
                  <Select value={projectKey} onChange={(e) => setProjectKey(e.target.value)}>
                    {data.projects.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.name} ({p.key})
                      </option>
                    ))}
                  </Select>
                </label>
                <Button appearance="primary" onClick={create} isLoading={busy} disabled={busy || picked.size === 0 || !projectKey}>
                  {busy ? 'Creating' : `Create ${plural(picked.size, 'work item')}`}
                </Button>
              </div>
            )}
          </>
        )
      )}

      {result && (
        <div className="stack-16">
          {result.created.length > 0 && (
            <SectionMessage appearance="success" title={`Created ${plural(result.created.length, 'handoff work item')}`}>
              <ul className="plain-list">
                {result.created.map((c) => (
                  <li key={c.key}>
                    <a
                      href={c.url}
                      onClick={(e) => {
                        e.preventDefault();
                        openLink(c.url);
                      }}
                    >
                      {c.key}
                    </a>{' '}
                    <span className="meta">{nameOf[c.areaId]}</span>
                  </li>
                ))}
              </ul>
            </SectionMessage>
          )}
          {result.skipped.length > 0 && (
            <SectionMessage appearance="information" title="Already in progress">
              <p>These areas already have an open handoff: {result.skipped.map((s) => `${s.key} (${nameOf[s.areaId]})`).join(', ')}.</p>
            </SectionMessage>
          )}
          {result.failed.length > 0 && (
            <SectionMessage appearance="error" title={`Couldn’t create ${plural(result.failed.length, 'work item')}`}>
              <ul className="plain-list">
                {result.failed.map((f) => (
                  <li key={f.areaId}>
                    {nameOf[f.areaId]}: {f.error}
                  </li>
                ))}
              </ul>
            </SectionMessage>
          )}
        </div>
      )}
    </section>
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
