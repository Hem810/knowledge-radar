import React, { useEffect, useMemo, useState } from 'react';
import { getHandoffPlan, createHandoffTasks, openLink } from '../api.js';
import { AreaIcon, Avatar, Button, Icon, SectionMessage, Select, Spinner } from '../components.jsx';
import { firstName, pct, personName, plural } from '../format.js';

const EACH = '__each'; // "create each handoff in its own Jira space"
const ownSpace = (areaId) => (areaId.startsWith('jira:') ? areaId.slice(5).split('/')[0] : null);

/**
 * Turns a "what if" result into Jira work items: one knowledge-handoff task per exposed
 * area, assigned to the person who holds the knowledge and naming who should learn it.
 * The suggested backup can be changed, and each work item goes to its own Jira space.
 */
export default function HandoffPlanner({ personIds, people, onCreated }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [backups, setBackups] = useState({});
  const [target, setTarget] = useState(EACH);
  const [fallback, setFallback] = useState('');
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
      setBackups(Object.fromEntries(d.plan.tasks.map((t) => [t.areaId, t.backupId || ''])));
      const keys = new Set(d.projects.map((p) => p.key));
      setTarget(d.plan.tasks.some((t) => keys.has(ownSpace(t.areaId))) ? EACH : suggestProject(d));
      setFallback(suggestProject(d));
    } catch (e) {
      setError(String(e.message || e));
    }
  };

  const tasks = data?.plan?.tasks || [];
  const projects = data?.projects || [];
  const creatable = useMemo(() => new Set(projects.map((p) => p.key)), [projects]);
  const nameOf = useMemo(() => Object.fromEntries(tasks.map((t) => [t.areaId, t.areaName])), [tasks]);

  // Anyone active who isn't among the people away can be a backup; people who know more first.
  const candidates = useMemo(
    () =>
      Object.values(people)
        .filter((p) => p.active !== false && !personIds.includes(p.id))
        .sort((a, b) => b.knowsAreas - a.knowsAreas || a.name.localeCompare(b.name)),
    [people, personIds],
  );

  const chosen = tasks.filter((t) => picked.has(t.areaId));
  const needsFallback = target === EACH && chosen.some((t) => !creatable.has(ownSpace(t.areaId)));
  const missingBackup = chosen.filter((t) => !backups[t.areaId]).length;
  const destination = (t) => (target === EACH ? (creatable.has(ownSpace(t.areaId)) ? ownSpace(t.areaId) : fallback) : target);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const perSpace = target === EACH;
      const r = await createHandoffTasks({
        personIds,
        areaIds: [...picked],
        projectKey: perSpace ? fallback : target,
        perSpace,
        backups: Object.fromEntries(Object.entries(backups).filter(([, id]) => id)),
      });
      setResult(r);
      onCreated?.();
    } catch (e) {
      setError(String(e.message || e));
    } finally {
      setBusy(false);
    }
  };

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
          <p>Nothing was changed in Jira. Try again in a moment. ({error})</p>
        </SectionMessage>
      )}
      {!data && !error && (
        <div className="center">
          <Spinner />
        </div>
      )}

      {data && !result &&
        (tasks.length === 0 ? (
          <p className="meta">Nothing needs a handoff. The rest of the team already shares this knowledge.</p>
        ) : (
          <>
            <p className="meta">Each work item is assigned to the person who holds the knowledge. Choose who should learn it; we suggest the person who knows the area best after them.</p>
            <ul className="handoff__list">
              {tasks.map((t) => {
                const on = picked.has(t.areaId);
                return (
                  <li key={t.areaId} className={`handoff__row${on ? '' : ' is-off'}`}>
                    <input
                      type="checkbox"
                      className="checkbox"
                      id={`handoff-${t.areaId}`}
                      checked={on}
                      onChange={(e) => toggle(t.areaId, e.target.checked)}
                      aria-label={`Create a handoff for ${t.areaName}`}
                    />
                    <AreaIcon source={t.source} />
                    <label className="handoff__area" htmlFor={`handoff-${t.areaId}`}>
                      <span className="truncate">{t.areaName}</span>
                      <span className="meta truncate">
                        {t.parentName ? `Component in ${t.parentName}` : t.source === 'confluence' ? 'Confluence space' : 'Jira space'}
                        {on && destination(t) ? ` · created in ${destination(t)}` : ''}
                      </span>
                    </label>
                    <span className="handoff__flow">
                      <Avatar person={people[t.holderId]} id={t.holderId} size={24} />
                      <span>
                        {firstName(people[t.holderId], t.holderId)} <span className="meta">({pct(t.holderShare)})</span>
                      </span>
                      <Icon name="arrowRight" label="hands off to" />
                      <Select
                        className={`handoff__backup${!backups[t.areaId] && on ? ' is-missing' : ''}`}
                        value={backups[t.areaId] || ''}
                        onChange={(e) => setBackups({ ...backups, [t.areaId]: e.target.value })}
                        aria-label={`Who should learn ${t.areaName}`}
                      >
                        <option value="">Choose a backup</option>
                        {candidates.map((p) => (
                          <option key={p.id} value={p.id}>
                            {personName(p, p.id)}
                            {p.id === t.backupId ? ' (suggested)' : ''}
                          </option>
                        ))}
                      </Select>
                    </span>
                  </li>
                );
              })}
            </ul>
            {projects.length === 0 ? (
              <SectionMessage appearance="warning" title="You can’t create work items here">
                <p>You don’t have permission to create work items in any Jira space. Ask a Jira admin for the Create work items permission.</p>
              </SectionMessage>
            ) : (
              <div className="handoff__foot">
                <div className="handoff__targets">
                  <label className="field-inline">
                    <span className="field-label">Create in</span>
                    <Select value={target} onChange={(e) => setTarget(e.target.value)}>
                      <option value={EACH}>Each area’s own Jira space</option>
                      {projects.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.name} ({p.key})
                        </option>
                      ))}
                    </Select>
                  </label>
                  {needsFallback && (
                    <label className="field-inline">
                      <span className="field-label">Everything else in</span>
                      <Select value={fallback} onChange={(e) => setFallback(e.target.value)}>
                        {projects.map((p) => (
                          <option key={p.key} value={p.key}>
                            {p.name} ({p.key})
                          </option>
                        ))}
                      </Select>
                    </label>
                  )}
                </div>
                <div className="handoff__submit">
                  {missingBackup > 0 && <span className="meta">{plural(missingBackup, 'work item')} without a backup yet</span>}
                  <Button appearance="primary" onClick={create} isLoading={busy} disabled={busy || chosen.length === 0 || (needsFallback && !fallback)}>
                    {busy ? 'Creating' : `Create ${plural(chosen.length, 'work item')}`}
                  </Button>
                </div>
              </div>
            )}
          </>
        ))}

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

/** Default space: the Jira space most of the exposed areas belong to, if the user can create there. */
function suggestProject({ plan, projects }) {
  const keys = new Set(projects.map((p) => p.key));
  const counts = {};
  for (const t of plan.tasks) {
    const key = ownSpace(t.areaId);
    if (key && keys.has(key)) counts[key] = (counts[key] || 0) + 1;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : projects[0]?.key || '';
}
