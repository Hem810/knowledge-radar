# Knowledge Radar

**Who understands which part of the work — and where that knowledge rests on a single person.**

Knowledge Radar is a Forge app for Jira and Confluence. It reads the hands-on work people have
done (Jira work items, comments and work logs, plus the Confluence pages they wrote, via
Atlassian's Teamwork Graph) and turns it into three answers:

- **Who should I ask?** The people who understand a space, component or work item best, with the
  evidence behind each name.
- **Where is knowledge fragile?** Areas where one person holds most of the knowledge, or where the
  expert has already left.
- **What if someone is away?** Which areas would have nobody left who knows them, and who the best
  backup is. One click turns that into knowledge-handoff work items in Jira.

It's about finding help and spreading knowledge, never about measuring how much people work.

## Where it appears

| Surface | What it does |
| --- | --- |
| **Jira → Apps → Knowledge Radar** | Risk radar (every area, riskiest first), Who to ask (search and people directory), What if? (absence simulation and handoff planner) |
| **Work item panel: "Who knows this best?"** | The best people to ask about the work item you're looking at, and who's already on it |
| **Rovo agent: Knowledge Radar** | Ask in plain language: "Which areas depend on a single person?", "What would stall if I were away?", "Who knows this work item best?" It can also create handoff work items after you confirm |

## Setup for judges

You need a Jira Cloud site. Confluence and Rovo are optional but recommended: Confluence adds the
pages people wrote (through Teamwork Graph), and Rovo enables the agent.

1. Open the install link: `INSTALL_LINK` and choose your site. Jira is required; also select
   Confluence if your site has it. Approve the permissions.
2. In Jira, open **Apps → Knowledge Radar** and select **Run first scan**. Keep the page open; the
   scan takes a minute or two (it reads up to two years of work in every Jira space you can see).
3. Explore:
   - **Risk radar**: select any area to see who to ask and why, then **Simulate … absence**.
   - **What if?**: pick one or more people, then **Plan handoffs** to create handoff work items.
   - Open any Jira work item and expand **Who knows this best?** in the right-hand panel.
   - Open **Rovo**, choose the **Knowledge Radar** agent, and try a conversation starter.

The app works best on a site with some history: several people working across a few spaces.

## How it works

**Signals.** Each contribution is weighted by how much it says about understanding the work:
resolving a work item (5), being assigned open work (3), logging work (2), commenting (1.5),
reporting (1), other updates (0.5); writing a Confluence page (4), last editing one (2), owning one (1).
Recent work counts more (knowledge halves in value every year, but never drops below 20%), and no
single work item can dominate an area.

**Areas.** Every Jira space, every component inside it, and every Confluence space.

**Bus factor.** The fewest people who together hold half of an area's knowledge.

**Risk.**

| Level | Rule |
| --- | --- |
| Critical | The main expert has left holding 30% or more, or one person holds 75% or more of an area with ongoing work |
| High | One person holds half or more of the knowledge |
| Medium | Two people hold half, or one person holds it but the area has been dormant for over a year |
| Healthy | Three or more people share the knowledge |

Every risk comes with plain-language reasons, and every name comes with the evidence behind it.

**Data sources.** Jira work items come from the Jira REST API. Confluence pages and teams come
from Atlassian's Teamwork Graph. On some sites Teamwork Graph doesn't yet return Jira work items,
so the app combines both sources.

## Privacy and permissions

- Every call runs **as the signed-in user**, so a scan only sees what that person can see.
- Results are **filtered to each viewer's permissions**. Areas from Jira spaces or Confluence
  spaces you can't see never appear, not even their names.
- Results are stored in the app's Forge storage on Atlassian's infrastructure. The app has no
  egress permissions, sends no data outside Atlassian, and is eligible for the **Runs on
  Atlassian** program. Profile photos load from the same addresses Jira itself uses.
- Handoff work items are created as the user, so Jira's own Create work items permission applies.

## Development

```bash
npm install                 # backend dependencies
npm test                    # unit tests for the scoring engine, matching, handoffs and summaries
cd static/radar
npm install
npm run build               # build the Custom UI
npm run mock                # run the UI locally against a made-up organisation (no Jira needed)
```

The local preview (`npm run mock`, then open http://localhost:5173) swaps the Forge bridge for
`static/radar/dev/mock-bridge.js`, which runs the real scoring engine over the made-up organisation
in `dev/fixture.js`. URL options: `?theme=dark`, `?state=empty`, `?surface=issue`,
`?modal=jira:WEB/Auth`, `?latency=0`.

Deploy and install with the Forge CLI:

```bash
forge deploy -e development
forge install --site <your-site>.atlassian.net --product jira -e development
forge install --site <your-site>.atlassian.net --product confluence -e development   # optional, same installation
```

### Project layout

```
manifest.yml            Jira global page, work item panel, Rovo agent and its four actions
src/index.js            Resolver: scanning (in small steps driven by the UI), reading results, handoffs
src/rovo.js             Rovo agent actions
src/lib/engine.js       Scoring: knowledge map, bus factor, risk, absence simulation (pure, tested)
src/lib/jira.js         Jira collector
src/lib/twg.js          Teamwork Graph collector (Confluence pages and teams)
src/lib/handoff.js      Handoff plan and work item creation
static/radar/           Custom UI (React), styled with Atlassian design tokens
test/                   Node test suite
```

The UI follows the Atlassian Design System: design tokens for every color (so it matches light
and dark themes), the 8px spacing grid, ADS typography, and sentence-case content.
