# Knowledge Radar privacy policy

_Last updated: December 6, 2026_

Knowledge Radar is a Forge app for Jira and Confluence Cloud. It helps teams see who understands
which part of the work and where that knowledge rests on a single person. This policy explains
what data the app reads, what it stores, and who can see it.

## What the app reads

When someone runs a scan, the app reads, **as that person** and only what they're allowed to see:

- **Jira**: work items from the last two years (up to the 500 most recently updated per space),
  including who was assigned, who reported them, comments, work logs and change history.
- **Jira users**: account IDs, display names, whether accounts are active, and profile photo
  addresses.
- **Teamwork Graph**: the Confluence pages and blog posts each person created or last edited,
  and the teams they belong to.

The app doesn't use or store the text of comments, descriptions or pages. It only uses who did
what, and when, plus titles and links for examples.

## What the app stores

Results are stored in the app's **Forge storage**, on Atlassian's infrastructure:

- For each area (a Jira space, a component, or a Confluence space): its name, activity counts,
  risk level and reasons, and the people who know it best, with their share of the knowledge,
  contribution counts and up to three example work items or pages (titles and links).
- For each person who appears in results: account ID, display name, active status, profile photo
  address and team names.
- The keys of knowledge-handoff work items the app created.

Each new scan replaces the previous results. Temporary data used during a scan is deleted when the
scan finishes or when the next scan starts.

## Who can see it

- Anyone on the site who can open the app can see results, but **only for areas they have
  permission to see** in Jira or Confluence. Areas from spaces they can't access aren't shown,
  not even by name.
- The app is about finding the right person to ask and spreading knowledge. It doesn't rank
  people by productivity, and shouldn't be used for performance reviews.

## Where data goes

- The app has **no egress permissions**: it doesn't send data to any service outside Atlassian,
  and it's eligible for Atlassian's Runs on Atlassian program.
- Profile photos are loaded by your browser from the same addresses Jira itself uses.
- Creating handoff work items is always a deliberate action by a user, and they're created as
  that user, so Jira's own permissions apply.

## Closed accounts and deletion

- Jira reports closed accounts as "Former user". The app shows them as "Former teammate" and
  doesn't store their previous names. The next scan replaces any older results.
- When the app is uninstalled, its Forge storage is deleted by Atlassian under the Forge platform's
  data retention rules.

## Contact

Questions about this policy or the app: use the support contact shown on the app’s installation page.
