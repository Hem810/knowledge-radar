/**
 * Small building blocks that follow the Atlassian Design System (atlassian.design):
 * design tokens for every color, the 8px spacing grid, sentence-case labels, and the
 * same anatomy as the ADS components they stand in for (Lozenge, Badge, Button,
 * Section message, Empty state, Avatar, Tabs, Spinner, Progress bar).
 */
import React, { useId, useRef, useState } from 'react';
import { RISK, pct, initials, avatarColor, personName, changeDirection, shortDate } from './format.js';

/* ------------------------------------------------------------------------------------ */
/* Icons: 16px, drawn with currentColor so they follow the text or icon token around them */
/* ------------------------------------------------------------------------------------ */

const ICONS = {
  cross: <path d="M4 4l8 8M12 4l-8 8" />,
  chevronRight: <path d="M6 3.5 10.5 8 6 12.5" />,
  chevronDown: <path d="M3.5 6 8 10.5 12.5 6" />,
  arrowRight: <path d="M2.75 8h10.5M9 3.75 13.25 8 9 12.25" />,
  search: (
    <>
      <circle cx="7" cy="7" r="4.25" />
      <path d="m10.25 10.25 3.5 3.5" />
    </>
  ),
  refresh: <path d="M13.25 8A5.25 5.25 0 1 1 11.7 4.3M13.25 2.5v3h-3" />,
  check: <path d="m3.25 8.5 3 3 6.5-7" />,
  arrowUp: <path d="M8 13.25V2.75M3.75 7 8 2.75 12.25 7" />,
  arrowDown: <path d="M8 2.75v10.5M3.75 9 8 13.25 12.25 9" />,
  people: (
    <>
      <circle cx="6" cy="5.5" r="2.25" />
      <path d="M2 13.25c0-2.2 1.8-3.75 4-3.75s4 1.55 4 3.75M10.5 3.5a2.25 2.25 0 0 1 0 4.25M12 9.75c1.25.5 2 1.75 2 3.5" />
    </>
  ),
};

export function Icon({ name, size = 16, label }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {ICONS[name]}
    </svg>
  );
}

/** Filled status icons used by section messages (information, warning, error, success, discovery). */
function StatusIcon({ appearance }) {
  const inner = 'var(--c-surface)';
  const shapes = {
    information: (
      <>
        <circle cx="8" cy="8" r="7" fill="currentColor" />
        <path d="M8 7.25v4" stroke={inner} strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="8" cy="4.9" r="0.9" fill={inner} />
      </>
    ),
    warning: (
      <>
        <path d="M6.7 1.9a1.5 1.5 0 0 1 2.6 0l6 10.6A1.5 1.5 0 0 1 14 14.75H2a1.5 1.5 0 0 1-1.3-2.25z" fill="currentColor" />
        <path d="M8 5.5v4" stroke={inner} strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="8" cy="11.9" r="0.9" fill={inner} />
      </>
    ),
    error: (
      <>
        <path d="M5.1 1h5.8L15 5.1v5.8L10.9 15H5.1L1 10.9V5.1z" fill="currentColor" />
        <path d="M8 4.5v4.25" stroke={inner} strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="8" cy="11.25" r="0.9" fill={inner} />
      </>
    ),
    success: (
      <>
        <circle cx="8" cy="8" r="7" fill="currentColor" />
        <path d="m4.75 8.25 2.25 2.25 4.25-4.75" stroke={inner} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    discovery: (
      <>
        <circle cx="8" cy="8" r="7" fill="currentColor" />
        <path d="M6.1 6.2a2 2 0 1 1 2.7 1.85c-.5.2-.8.6-.8 1.15v.3" stroke={inner} strokeWidth="1.5" fill="none" strokeLinecap="round" />
        <circle cx="8" cy="11.6" r="0.9" fill={inner} />
      </>
    ),
  };
  return (
    <svg className="icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      {shapes[appearance] || shapes.information}
    </svg>
  );
}

/* ------------------------------------------------------------------------------------ */
/* People                                                                                */
/* ------------------------------------------------------------------------------------ */

/** Circular avatar: the person's profile photo when there is one, otherwise their initials. */
export function Avatar({ person, id, size = 24, label }) {
  const [broken, setBroken] = useState(false);
  const departed = person?.active === false;
  const name = personName(person, id);
  const photo = !departed && !broken && person?.avatarUrl;
  return (
    <span
      className={`avatar avatar--${size}${departed ? ' avatar--departed' : ''}`}
      style={photo || departed ? undefined : { background: avatarColor(id) }}
      role={label ? 'img' : undefined}
      aria-label={label ? name : undefined}
      aria-hidden={label ? undefined : true}
    >
      {photo ? (
        <img src={person.avatarUrl} alt="" onError={() => setBroken(true)} />
      ) : departed ? (
        <Icon name="people" size={Math.round(size * 0.55)} />
      ) : (
        initials(person?.name)
      )}
    </span>
  );
}

/** Overlapping avatars, each with its name in a tooltip. */
export function AvatarGroup({ people, entries, size = 24, max = 4 }) {
  const shown = entries.slice(0, max);
  const extra = entries.length - shown.length;
  return (
    <span className="avatar-group">
      {shown.map((e) => (
        <span key={e.personId} className="avatar-group__item" title={`${personName(people[e.personId], e.personId)} · ${pct(e.share)}`}>
          <Avatar person={people[e.personId]} id={e.personId} size={size} />
        </span>
      ))}
      {extra > 0 && <span className={`avatar avatar--${size} avatar--more`}>+{extra}</span>}
    </span>
  );
}

export function Person({ person, id, sub, size = 24 }) {
  return (
    <span className="person">
      <Avatar person={person} id={id} size={size} />
      <span className="person__text">
        <span className="person__name">
          <span className="truncate">{personName(person, id)}</span>
          {person?.active === false && <Lozenge>Left</Lozenge>}
        </span>
        {sub && <span className="person__sub truncate">{sub}</span>}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------------------------ */
/* Status and data                                                                       */
/* ------------------------------------------------------------------------------------ */

/** ADS Lozenge. appearance: default | success | removed | moved | inprogress | new. */
export function Lozenge({ appearance = 'default', isBold = false, children }) {
  return <span className={`lozenge lozenge--${appearance}${isBold ? ' lozenge--bold' : ''}`}>{children}</span>;
}

/** A knowledge-handoff work item this app created, in progress or done. Opens the work item. */
export function HandoffTag({ handoff, onOpen }) {
  const done = handoff.status === 'done';
  return (
    <button
      type="button"
      className="tag-btn"
      title={done ? `Handoff ${handoff.key} is done` : `Handoff ${handoff.key} is in progress`}
      onClick={(e) => {
        e.stopPropagation();
        onOpen?.(handoff);
      }}
    >
      <Lozenge appearance={done ? 'success' : 'inprogress'}>
        {done ? 'Handed off' : 'Handoff'} {handoff.key}
      </Lozenge>
    </button>
  );
}

export function RiskLozenge({ level }) {
  const r = RISK[level] || RISK.insufficient;
  return (
    <Lozenge appearance={r.lozenge} isBold={r.bold}>
      {r.label}
    </Lozenge>
  );
}

/** How an area's risk moved since the previous scan: an arrow, or "New" for a newly mapped area. */
export function RiskChange({ change, since }) {
  const dir = changeDirection(change);
  if (!dir) return null;
  if (dir === 'new') return <Lozenge appearance="new">New</Lozenge>;
  const was = RISK[change.from]?.label || change.from;
  const label = `${dir === 'worse' ? 'Riskier' : 'Improved'}: was ${was}${since ? ` on ${shortDate(since)}` : ''}`;
  return (
    <span className={`risk-change risk-change--${dir}`} title={label} role="img" aria-label={label}>
      <Icon name={dir === 'worse' ? 'arrowUp' : 'arrowDown'} size={14} />
    </span>
  );
}

/** ADS Badge: a number only. */
export function Badge({ children, appearance = 'default' }) {
  return <span className={`badge badge--${appearance}`}>{children}</span>;
}

/** Share of an area's knowledge, as a thin bar with the percentage beside it. */
export function ShareBar({ share, tone = 'brand', label = true, width }) {
  return (
    <span className="sharebar" title={`${pct(share)} of this area’s knowledge`}>
      <span className="sharebar__track" style={width ? { width } : undefined}>
        <span className={`sharebar__fill sharebar__fill--${tone}`} style={{ width: pct(Math.min(1, share)) }} />
      </span>
      {label && <span className="sharebar__label">{pct(share)}</span>}
    </span>
  );
}

/** ADS Progress bar (determinate). */
export function ProgressBar({ value, label }) {
  return (
    <span className="progressbar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <span className="progressbar__fill" style={{ width: `${Math.max(2, Math.min(100, value * 100))}%` }} />
    </span>
  );
}

export function Stat({ value, label, hint, lozenge, delta }) {
  return (
    <div className="stat">
      {lozenge}
      <span className="stat__value">
        {value}
        {delta ? <span className="stat__delta">{delta > 0 ? `+${delta}` : `−${-delta}`} since last scan</span> : null}
      </span>
      <span className="stat__label">{label}</span>
      {hint && <span className="stat__hint">{hint}</span>}
    </div>
  );
}

/** Square tile marking where an area lives: a Jira space or a Confluence space. */
export function AreaIcon({ source, size = 24 }) {
  const confluence = source === 'confluence';
  return (
    <span className={`area-icon area-icon--${confluence ? 'confluence' : 'jira'}`} style={{ width: size, height: size }} title={confluence ? 'Confluence space' : 'Jira space'}>
      <svg viewBox="0 0 16 16" width={Math.round(size * 0.6)} height={Math.round(size * 0.6)} aria-hidden="true">
        {confluence ? (
          <path d="M4 2h5.5L12 4.5V14H4z M9 2v3h3 M6 8h4 M6 10.5h4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
        ) : (
          <path d="M8 2.2 13.8 8 8 13.8 2.2 8z M8 5.6 10.4 8 8 10.4 5.6 8z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        )}
      </svg>
    </span>
  );
}

/* ------------------------------------------------------------------------------------ */
/* Actions and inputs                                                                    */
/* ------------------------------------------------------------------------------------ */

/** ADS Button. appearance: default | primary | subtle | link. */
export function Button({ children, appearance = 'default', iconBefore, iconAfter, isLoading, isSelected, spacing, className = '', ...props }) {
  const cls = ['btn', `btn--${appearance}`, spacing === 'compact' && 'btn--compact', isSelected && 'is-selected', isLoading && 'is-loading', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" className={cls} aria-pressed={isSelected === undefined ? undefined : isSelected} aria-busy={isLoading || undefined} {...props}>
      {isLoading && <Spinner size="small" inverse={appearance === 'primary'} />}
      {!isLoading && iconBefore && <Icon name={iconBefore} />}
      <span className="btn__label">{children}</span>
      {iconAfter && <Icon name={iconAfter} />}
    </button>
  );
}

export function IconButton({ icon, label, onClick }) {
  return (
    <button type="button" className="icon-btn" onClick={onClick} aria-label={label} title={label}>
      <Icon name={icon} />
    </button>
  );
}

/** Text field with an optional search icon. */
export function TextField({ icon, className = '', ...props }) {
  return (
    <span className={`textfield${icon ? ' textfield--icon' : ''} ${className}`}>
      {icon && <Icon name={icon} />}
      <input className="textfield__input" {...props} />
    </span>
  );
}

export function Select({ children, className = '', ...props }) {
  return (
    <span className={`select ${className}`}>
      <select className="select__input" {...props}>
        {children}
      </select>
      <Icon name="chevronDown" />
    </span>
  );
}

/** ADS Tabs with arrow-key navigation (WAI-ARIA tabs pattern). */
export function Tabs({ tabs, selected, onChange, label }) {
  const refs = useRef({});
  const base = useId();
  const onKeyDown = (e) => {
    const i = tabs.findIndex((t) => t.id === selected);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const tab = tabs[(next + tabs.length) % tabs.length];
    onChange(tab.id);
    refs.current[tab.id]?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((t) => (
        <button
          key={t.id}
          ref={(el) => (refs.current[t.id] = el)}
          type="button"
          role="tab"
          id={`${base}-${t.id}`}
          aria-selected={selected === t.id}
          tabIndex={selected === t.id ? 0 : -1}
          className={`tabs__tab${selected === t.id ? ' is-selected' : ''}`}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------------------------ */
/* Feedback                                                                              */
/* ------------------------------------------------------------------------------------ */

/** ADS Spinner. size: small (16) | medium (24) | large (48). */
export function Spinner({ size = 'medium', inverse = false, label = 'Loading' }) {
  const px = { small: 16, medium: 24, large: 48 }[size] || size;
  return (
    <svg className={`spinner${inverse ? ' spinner--inverse' : ''}`} viewBox="0 0 16 16" width={px} height={px} role="img" aria-label={label}>
      <circle cx="8" cy="8" r="7" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="34" strokeDashoffset="10" />
    </svg>
  );
}

/** ADS Section message. appearance: information | warning | error | success | discovery. */
export function SectionMessage({ appearance = 'information', title, children, actions, className = '' }) {
  return (
    <section className={`section-message section-message--${appearance} ${className}`} role={appearance === 'error' ? 'alert' : undefined}>
      <span className="section-message__icon">
        <StatusIcon appearance={appearance} />
      </span>
      <div className="section-message__body">
        {title && <h2 className="section-message__title">{title}</h2>}
        {children && <div className="section-message__content">{children}</div>}
        {actions && <div className="section-message__actions">{actions}</div>}
      </div>
    </section>
  );
}

/** ADS Empty state: image, heading, one or two sentences, one primary action. */
export function EmptyState({ header, description, primaryAction, size = 'wide', image = 'radar' }) {
  return (
    <div className={`empty-state empty-state--${size}`}>
      <div className="empty-state__image" aria-hidden="true">
        {image === 'radar' ? <RadarArt /> : <PeopleArt />}
      </div>
      <h2 className="empty-state__header">{header}</h2>
      {description && <p className="empty-state__description">{description}</p>}
      {primaryAction && <div className="empty-state__actions">{primaryAction}</div>}
    </div>
  );
}

function RadarArt() {
  return (
    <svg viewBox="0 0 160 120" width="160" height="120">
      <g fill="none" stroke="var(--c-border)" strokeWidth="2">
        <circle cx="80" cy="60" r="54" />
        <circle cx="80" cy="60" r="36" />
        <circle cx="80" cy="60" r="18" />
      </g>
      <path d="M80 60 L126 32" stroke="var(--c-icon-information)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="80" cy="60" r="4" fill="var(--c-icon-information)" />
      <circle cx="110" cy="40" r="6" fill="var(--c-icon-danger)" />
      <circle cx="56" cy="84" r="5" fill="var(--c-icon-warning)" />
      <circle cx="102" cy="88" r="4" fill="var(--c-icon-success)" />
      <circle cx="48" cy="40" r="4" fill="var(--c-icon-success)" />
    </svg>
  );
}

function PeopleArt() {
  return (
    <svg viewBox="0 0 160 120" width="160" height="120">
      <circle cx="80" cy="46" r="18" fill="var(--c-bg-neutral)" stroke="var(--c-border)" strokeWidth="2" />
      <path d="M46 100c0-19 15-32 34-32s34 13 34 32" fill="var(--c-bg-neutral)" stroke="var(--c-border)" strokeWidth="2" />
      <circle cx="122" cy="34" r="10" fill="var(--c-icon-success)" />
      <path d="m117 34 4 4 6-7" stroke="var(--c-surface)" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Grey placeholder blocks shown while the first data loads (ADS Skeleton). */
export function Skeleton({ width = '100%', height = 16, radius }) {
  return <span className="skeleton" style={{ width, height, borderRadius: radius }} aria-hidden="true" />;
}

/** A button styled as a link, for actions inside text and table cells. */
export function LinkButton({ children, className = '', ...props }) {
  return (
    <button type="button" className={`link-btn ${className}`} {...props}>
      {children}
    </button>
  );
}
