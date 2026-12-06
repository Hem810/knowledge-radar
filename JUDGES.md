# Knowledge Radar: setup and testing guide for judges

Setup takes about 5 minutes, including a 1 to 2 minute first scan.

**Installation link:** [Install Knowledge Radar](https://developer.atlassian.com/console/install/c2f6f3ae-4d4f-4d76-9f35-79217d38e7fa?signature=AYABeKzlGszeVaRliKVF8if6u%2FgAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJQO5921UMbFih8R36wPKbAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGKZY1Ud5ruy2QAXkQIBEIA7kCqci9GgUUosiHyHljyunBecaK4mzFfYaizAAupFhK1fQ4W6gD7Dznt1ySwTEh%2FyvkFBOtGlCRKyvcAAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHjZhyMj%2BGyw%2Fo6H0e7Pcb2AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM%2BjtxG1byz%2FCN6K3TAgEQgDvKTsSt230zBIMDozjJXGl2bK2nDHma0cNLcL%2Bbko3Ypb1p8rVxpCEY14EoOFwLqnLsgsAv8Up6ptUW8gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAYeNBpkkHiEncIHq3LTjtKsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzw1GL5w1bAPvYSsQ8CARCAO3x0LsA4TDNeFGs%2B62Oc2Gidx9ARXEm40t5f4lem%2FDiDwKWByCrTZZZlWGil2abaoNDgpwCxadl3y%2B9cAgAAAAAMAAAQAAAAAAAAAAAAAAAAANPPeMAgztw6HupQha2D%2FJX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIS2SGQbsnjx2EFcDLwFyh6Xrg%2FVxPPatdRXpuVefN9v5EfPMh1DavzUEVUXjO2rVcrW3%2BbR5mwt1flDCQrmhge9xQ%3D&product=jira&product=confluence)

<details><summary>Full link (to copy)</summary>

```
https://developer.atlassian.com/console/install/c2f6f3ae-4d4f-4d76-9f35-79217d38e7fa?signature=AYABeKzlGszeVaRliKVF8if6u%2FgAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJQO5921UMbFih8R36wPKbAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGKZY1Ud5ruy2QAXkQIBEIA7kCqci9GgUUosiHyHljyunBecaK4mzFfYaizAAupFhK1fQ4W6gD7Dznt1ySwTEh%2FyvkFBOtGlCRKyvcAAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHjZhyMj%2BGyw%2Fo6H0e7Pcb2AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM%2BjtxG1byz%2FCN6K3TAgEQgDvKTsSt230zBIMDozjJXGl2bK2nDHma0cNLcL%2Bbko3Ypb1p8rVxpCEY14EoOFwLqnLsgsAv8Up6ptUW8gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAYeNBpkkHiEncIHq3LTjtKsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzw1GL5w1bAPvYSsQ8CARCAO3x0LsA4TDNeFGs%2B62Oc2Gidx9ARXEm40t5f4lem%2FDiDwKWByCrTZZZlWGil2abaoNDgpwCxadl3y%2B9cAgAAAAAMAAAQAAAAAAAAAAAAAAAAANPPeMAgztw6HupQha2D%2FJX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIS2SGQbsnjx2EFcDLwFyh6Xrg%2FVxPPatdRXpuVefN9v5EfPMh1DavzUEVUXjO2rVcrW3%2BbR5mwt1flDCQrmhge9xQ%3D&product=jira&product=confluence
```

</details>

## Before you start

- You need to be a **site admin** on the site you install to (Forge requires this for any shared app).
- The app works on any Jira Cloud site, and is designed for the Atlassian demo sites, which have
  Jira, Confluence and Rovo. Confluence and Rovo are optional:
  - Without **Confluence**, the app maps Jira work only (no Confluence pages from Teamwork Graph).
  - Without **Rovo**, everything works except the Rovo agent.

## 1. Install

1. Open the installation link above and select **Get app**.
2. Choose your site. Jira is selected automatically. Under **Select any additional Atlassian
   apps**, tick **Confluence**. It's unticked by default, and without it the app can't see the
   Confluence pages people wrote.
3. Select **Install**.

## 2. Run the first scan

1. In Jira, open **Apps → Knowledge Radar** (in the sidebar, under **Apps**).
2. Select **Run first scan**. Keep the page open while it runs (a progress bar shows each step).
   It reads up to two years of work in every Jira space you can see, then asks Teamwork Graph
   which Confluence pages each person wrote.
3. When it finishes, you'll see four summary cards (Critical, High, Medium, Healthy) and the
   **Risk radar** list, riskiest areas first.

## 3. Things to try (about 3 minutes)

**Risk radar: where does knowledge rest on one person?**
- Select the riskiest area at the top of **Needs attention**. A modal explains *why* it's at
  risk and ranks **who to ask**, with the evidence behind each name (work items resolved, pages
  written, comments) and links to examples.
- In the modal, select **Simulate [name]'s absence**.

**What if? Plan for someone being away**
- The modal's button opens **What if?** with that person selected. You'll see which areas would
  have **nobody left** who knows them, which have **thin cover**, and the best backup for each.
- Select **Plan handoffs**. Each exposed area gets a row: the person who holds the knowledge, and
  a suggested backup you can change. By default each work item goes into its own Jira space.
  Select **Create work items**: Knowledge Radar creates one handoff work item per area, assigned
  to the person who holds the knowledge and naming who should learn it. (This creates real work items in the space you choose, labeled
  `knowledge-handoff`. Back on the Risk radar, those areas now show a **Handoff** tag, which
  turns into **Handed off** once the work item is done.)

**Who to ask**
- Open the **Who to ask** tab. Search for an area by name, or pick a person in the directory to
  see what they're the go-to person for.

**On any work item**
- Open any Jira work item and expand **Who knows this best?** in the right-hand panel. It
  suggests the best people to ask about that work item (excluding you and the people already on
  it), and warns when the area's knowledge rests on one person.

**In Confluence**
- Open any Confluence page and select **Who knows this space?** in the byline under the title. It
  shows who understands that space best, its risk, and the matching Jira space's work.

**What changed**
- Select **Rescan** on the Knowledge Radar page. From the second scan on, the page says what
  changed since the previous scan, the summary cards show the difference, and the **Changed**
  filter lists areas that got riskier (↑), improved (↓) or are newly mapped.

**Rovo agent**
- Open **Ask Rovo**, switch agent to **Knowledge Radar**, and try a conversation starter:
  - *Which areas depend on a single person?*
  - *What changed since the last scan?*
  - *Who knows this work item best?* (from a work item)
  - *What would stall if Alana Grant were away?* (use any name from your site)
  - The agent can also create handoff work items. It's instructed to show the plan first and to
    ask which Jira space to use, and it only creates them after you confirm.

## What it's built with

- **Forge** Custom UI (React) for the Jira page, a modal, the work item panel and a Confluence page byline, styled with
  Atlassian design tokens, so it follows your light or dark theme.
- **Teamwork Graph** for the Confluence pages and blog posts each person wrote, and their teams.
- **Jira REST API** for work items, comments, work logs and change history.
- **Rovo agent** with four actions: find experts, list knowledge risks, simulate an absence, and
  create handoff work items.
- One installation spans **Jira (required) and Confluence (optional)**, so there's one agent and
  one set of results.

## Privacy

Everything runs as the signed-in user, and every result is filtered to what the viewer can see.
Results are stored in the app's Forge storage. The app has no egress permissions, sends no data
outside Atlassian, and is eligible for Runs on Atlassian. See [PRIVACY.md](PRIVACY.md).

## Troubleshooting

| What you see | What to do |
| --- | --- |
| "Run first scan" again after reloading | The scan didn't finish (the page was closed). Run it again and keep the page open. |
| No Confluence pages counted ("0 Confluence pages") | Confluence wasn't ticked during install. Open the installation link again, choose your site, tick **Confluence**, and select **Install**. Then select **Rescan**. |
| The Knowledge Radar agent isn't in Rovo | Check that Rovo is enabled on your site, then reload the page. |
| An area you expect is missing | Knowledge Radar only shows areas you have permission to see, and needs at least 3 work items or pages to judge an area. |
| "Who knows this best?" says the site hasn't been mapped | Run the first scan from **Apps → Knowledge Radar**. |
