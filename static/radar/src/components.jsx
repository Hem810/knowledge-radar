import React from 'react';
import { RISK, pct, initials, avatarColor, personName } from './format.js';

export function Avatar({ person, id, size = 28 }) {
  const name = personName(person, id);
  const departed = person?.active === false;
  return (
    <span
      className={`avatar${departed ? ' avatar--departed' : ''}`}
      style={{ width: size, height: size, fontSize: size * 0.4, background: departed ? undefined : avatarColor(id) }}
      title={name}
      aria-hidden="true"
    >
      {departed ? '?' : initials(person?.name)}
    </span>
  );
}

export function Person({ person, id, sub, size = 28 }) {
  return (
    <span className="person">
      <Avatar person={person} id={id} size={size} />
      <span className="person__text">
        <span className="person__name">
          {personName(person, id)}
          {person?.active === false && <span className="tag tag--departed">left</span>}
        </span>
        {sub && <span className="person__sub">{sub}</span>}
      </span>
    </span>
  );
}

export function RiskLozenge({ level }) {
  const r = RISK[level] || RISK.insufficient;
  return <span className={`lozenge lozenge--${r.tone}`}>{r.label}</span>;
}

export function ShareBar({ share, tone = 'brand', label = true }) {
  return (
    <span className="sharebar" title={`${pct(share)} of this area's knowledge`}>
      <span className="sharebar__track">
        <span className={`sharebar__fill sharebar__fill--${tone}`} style={{ width: pct(Math.min(1, share)) }} />
      </span>
      {label && <span className="sharebar__label">{pct(share)}</span>}
    </span>
  );
}

export function Stat({ value, label, tone, onClick, active }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={`stat${tone ? ` stat--${tone}` : ''}${active ? ' stat--active' : ''}`} onClick={onClick}>
      <span className="stat__value">{value}</span>
      <span className="stat__label">{label}</span>
    </Tag>
  );
}

export function Button({ children, appearance = 'default', ...props }) {
  return (
    <button className={`btn btn--${appearance}`} {...props}>
      {children}
    </button>
  );
}

export function Spinner({ size = 16 }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-label="Loading" />;
}

export function SourceIcon({ source }) {
  return (
    <span className={`source source--${source}`} title={source === 'confluence' ? 'Confluence space' : 'Jira space'}>
      {source === 'confluence' ? (
        // a page with a folded corner
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path fill="currentColor" d="M3 1h7l3 3v11H3V1Zm7 0v3h3" fillRule="evenodd" />
          <path d="M5.5 8h5M5.5 10.5h5" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      ) : (
        // a diamond
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path fill="currentColor" d="M8 1 15 8 8 15 1 8Z" />
          <path fill="#fff" d="M8 5.5 10.5 8 8 10.5 5.5 8Z" />
        </svg>
      )}
    </span>
  );
}

export function Empty({ title, children, action }) {
  return (
    <div className="empty">
      <div className="empty__art" aria-hidden="true">
        <svg viewBox="0 0 120 120" width="96" height="96">
          <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeOpacity=".15" strokeWidth="2" />
          <circle cx="60" cy="60" r="32" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="2" />
          <circle cx="60" cy="60" r="14" fill="none" stroke="currentColor" strokeOpacity=".4" strokeWidth="2" />
          <path d="M60 60 L101 37" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <circle cx="84" cy="44" r="5" fill="#E56910" />
          <circle cx="42" cy="78" r="4" fill="#1D7AFC" />
          <circle cx="76" cy="84" r="3" fill="#22A06B" />
        </svg>
      </div>
      <h2>{title}</h2>
      <div className="empty__body">{children}</div>
      {action}
    </div>
  );
}
