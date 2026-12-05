import React, { useEffect, useState } from 'react';
import { view } from '@forge/bridge';
import { getArea, openLink } from '../api.js';
import { AreaIcon, Badge, Button, IconButton, Person, SectionMessage, ShareBar, Skeleton } from '../components.jsx';
import { RISK, areaKind, describeCounts, firstName, num, pct, plural, shortDate, teamList, whenLower } from '../format.js';

const SHOWN = 3;

/**
 * Detail for one area, shown inside a Jira modal: why it's at risk, and who to ask about it
 * (with the evidence behind each name).
 */
export default function AreaDetail({ areaId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    getArea(areaId)
      .then((d) => (d ? setData(d) : setError('This area isn’t in the latest scan, or you no longer have access to it.')))
      .catch((e) => setError(`Something went wrong while loading this area. Close this and try again. (${e.message || e})`));
  }, [areaId]);

  const close = () => view.close();

  if (error) {
    return (
      <div className="modal">
        <ModalHeader title="Area unavailable" onClose={close} />
        <div className="modal__body">
          <SectionMessage appearance="warning">
            <p>{error}</p>
          </SectionMessage>
        </div>
        <footer className="modal__footer">
          <Button appearance="primary" onClick={close}>Close</Button>
        </footer>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="modal" aria-busy="true">
        <ModalHeader title={<Skeleton width={220} height={24} />} onClose={close} />
        <div className="modal__body">
          <Skeleton height={72} radius="var(--r-l)" />
          <div className="facts">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={60} radius="var(--r-l)" />)}</div>
          {[0, 1, 2].map((i) => <Skeleton key={i} height={88} radius="var(--r-l)" />)}
        </div>
      </div>
    );
  }

  const { area, people } = data;
  const risk = RISK[area.riskLevel] || RISK.insufficient;
  const top = area.experts[0];
  const topPerson = top && people[top.personId];
  const activeExperts = area.experts.filter((e) => people[e.personId]?.active !== false);
  const canSimulate = top && topPerson?.active !== false;

  return (
    <div className="modal">
      <ModalHeader
        title={area.name}
        eyebrow={
          <>
            <AreaIcon source={area.source} size={16} /> {areaKind(area, area.parentName ? { [area.parentId]: area.parentName } : undefined)}
          </>
        }
        onClose={close}
      />

      <div className="modal__body">
        <SectionMessage appearance={risk.message} title={risk.title}>
          {area.riskReasons.length === 1 ? (
            <p>{area.riskReasons[0]}</p>
          ) : (
            <ul>
              {area.riskReasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
        </SectionMessage>

        <dl className="facts">
          <div>
            <dt>Bus factor</dt>
            <dd>
              <Badge appearance={area.busFactor <= 1 ? 'danger' : area.busFactor === 2 ? 'warning' : 'default'}>{area.busFactor}</Badge>
            </dd>
          </div>
          <div>
            <dt>Know it well</dt>
            <dd>{plural(area.knowledgeableCount, 'person', 'people')}</dd>
          </div>
          <div>
            <dt>{area.source === 'confluence' ? 'Pages' : 'Work items'}</dt>
            <dd>{num(area.itemCount)}</dd>
          </div>
          <div>
            <dt>Last activity</dt>
            <dd>{area.lastActivity ? shortDate(area.lastActivity) : 'None'}</dd>
          </div>
        </dl>

        <h3 className="heading-small">Who to ask</h3>
        <p className="meta">Ranked by hands-on work in this area, with recent work counting more.</p>
        <ol className="experts">
          {(showAll ? area.experts : area.experts.slice(0, SHOWN)).map((e, i) => {
            const person = people[e.personId];
            const departed = person?.active === false;
            return (
              <li key={e.personId} className={`expert${departed ? ' expert--departed' : ''}`}>
                <span className="expert__rank" aria-label={`Rank ${i + 1}`}>{i + 1}</span>
                <div className="expert__body">
                  <div className="expert__top">
                    <Person person={person} id={e.personId} size={32} sub={departed ? 'Has left the organization' : teamList(person?.teams)} />
                    <ShareBar share={e.share} tone={departed ? 'neutral' : 'brand'} />
                  </div>
                  <p className="expert__evidence">
                    {describeCounts(e.counts)} · {departed ? 'last active' : 'active'} {whenLower(e.lastActive)}
                  </p>
                  {e.topItems.length > 0 && (
                    <ul className="expert__items" aria-label={`Examples of ${firstName(person, e.personId)}’s work`}>
                      {e.topItems.map((it) => (
                        <li key={it.id}>
                          <a
                            href={it.url}
                            onClick={(ev) => {
                              ev.preventDefault();
                              openLink(it.url);
                            }}
                          >
                            {it.kind === 'issue' && <span className="item-key">{it.id}</span>}
                            <span className="truncate">{it.title}</span>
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
        {!showAll && area.experts.length > SHOWN && (
          <Button appearance="subtle" className="align-start" onClick={() => setShowAll(true)}>
            Show {plural(area.experts.length - SHOWN, 'more person', 'more people')}
          </Button>
        )}
      </div>

      <footer className="modal__footer">
        {canSimulate && activeExperts.length < 2 && (
          <span className="meta modal__footer-note">
            Only {firstName(topPerson, top.personId)} knows this well. {pct(top.share)} of the knowledge rests on them.
          </span>
        )}
        <Button appearance="subtle" onClick={close}>Close</Button>
        {canSimulate && (
          <Button appearance="primary" onClick={() => view.close({ simulate: [top.personId] })}>
            Simulate {firstName(topPerson, top.personId)}’s absence
          </Button>
        )}
      </footer>
    </div>
  );
}

function ModalHeader({ title, eyebrow, onClose }) {
  return (
    <header className="modal__header">
      <div className="modal__heading">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="modal__title">{title}</h1>
      </div>
      <IconButton icon="cross" label="Close" onClick={onClose} />
    </header>
  );
}
