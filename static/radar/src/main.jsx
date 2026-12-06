import React from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import App from './App.jsx';
import AreaDetail from './views/AreaDetail.jsx';
import IssuePanel from './views/IssuePanel.jsx';
import SpacePanel from './views/SpacePanel.jsx';
import { SectionMessage } from './components.jsx';
import './styles.css';

// Match the Atlassian product theme (light/dark) and expose design tokens as CSS variables.
view.theme.enable().catch(() => {});

/** Shows a readable message instead of a blank page if something goes wrong while rendering. */
class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error('Knowledge Radar crashed', error, info.componentStack);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page">
        <SectionMessage appearance="error" title="Knowledge Radar ran into a problem">
          <p>Refresh the page to try again. If it keeps happening, this detail helps us fix it: {String(this.state.error.message || this.state.error)}</p>
        </SectionMessage>
      </div>
    );
  }
}

// The app's id (from manifest.yml). Jira module ids contain it, but Confluence's don't.
const APP_ID = 'c2f6f3ae-4d4f-4d76-9f35-79217d38e7fa';

/** URL of the Knowledge Radar global page in Jira (/jira/apps/<app>/<environment>). */
function radarUrlFrom(context) {
  const m = /extension\/([^/]+)\/([^/]+)\//.exec(context?.localId || '');
  if (m) return `/jira/apps/${m[1]}/${m[2]}`;
  return context?.environmentId ? `/jira/apps/${APP_ID}/${context.environmentId}` : null;
}

// One bundle, four surfaces: the full page, an area modal, the work item panel, and the
// Confluence page byline.
view.getContext().then((context) => {
  const ext = context?.extension || {};
  let ui;
  if (ext.modal?.areaId) ui = <AreaDetail areaId={ext.modal.areaId} />;
  else if (ext.type === 'jira:issueContext') ui = <IssuePanel issueKey={ext.issue?.key} radarUrl={radarUrlFrom(context)} />;
  else if (ext.type === 'confluence:contentBylineItem') {
    // The byline popup sizes itself to the content, so the content needs a definite width.
    document.documentElement.classList.add('in-popup');
    ui = <SpacePanel spaceKey={ext.space?.key} radarUrl={radarUrlFrom(context)} />;
  }
  else ui = <App />;
  createRoot(document.getElementById('root')).render(<ErrorBoundary>{ui}</ErrorBoundary>);
});
