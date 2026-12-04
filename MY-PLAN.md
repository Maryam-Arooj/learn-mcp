# Bootcamp Plan: CCDV-F Bootcamp Part I (Steps 00 to 06)

**Owner:** Maryam Arooj ([@Maryam-Arooj](https://github.com/Maryam-Arooj))
**Personal deadline:** Thursday, 11 December 2026
**Official deadline:** Sunday, 13 December 2026, 11:59 PM PKT (two days of buffer)
**Submission form:** https://forms.gle/u1m8F7UjDJxk3J9M6 (submit once; the response can be edited until the deadline). No pull requests to the upstream repository.
**Cloudflare workers.dev subdomain:** `maryam0099`

## Schedule

| Date | Work | Definition of done |
| --- | --- | --- |
| Fri 4 Dec | Step 00 committed, tagged and pushed; Step 01 built and deployed | `step-00-done` on GitHub; Step 01 live |
| Sat 5 Dec | Step 01 client testing and submission items; Step 02 | `step-01-done`, `step-02-done` |
| Sun 6 Dec | Step 03: resources and prompts | `step-03-done` |
| Mon 7 Dec | Step 04: authorization (Cloudflare D1 + Better Auth) | Sign-in works locally |
| Tue 8 Dec | Step 04: deploy, screenshots, project defence video | `step-04-done` |
| Wed 9 Dec | Step 05: relational databases on Neon (normal forms) | `step-05-done` |
| Thu 10 Dec | Step 06: Hyperdrive, write tools, row-level security | `step-06-done` |
| Thu 11 Dec | Final review and form submission | Form submitted |

If the schedule slips, Step 06 is the first step to drop. A strong partial submission can still be selected.

## Workflow for every step

1. **Plan:** Claude reads the step README and proposes a short plan; I approve it.
2. **Build:** Claude writes code only inside the step folder (from Step 02 on, starting from a copy of the previous step).
3. **Install:** I run `npm install` in PowerShell.
4. **Test locally:** `npx wrangler dev`, then the MCP Inspector (`npx @modelcontextprotocol/inspector`) and `npm test`.
5. **Understand:** Claude explains every file in plain language so I can defend the code to the judges.
6. **Deploy:** `npx wrangler deploy`. Production secrets are set only with `wrangler secret put`.
7. **Connect:** add the `/mcp` URL in claude.ai and ChatGPT; save `claude.png` and `chatgpt.png` in the step folder.
8. **Document:** `NOTES.md` starts with the live URL and ends with three reflection lines in my own words.
9. **Release:** in GitHub Desktop, review the diff, commit `step-XX: ...`, tag `step-XX-done`, push.

## Responsibilities

| Claude | Maryam |
| --- | --- |
| Plans, code, NOTES.md drafts, explanations | Runs commands (`npm install`, `wrangler dev`, `login`, `deploy`, `secret put`) |
| Diagnoses errors and gives the next command | Signs in to Cloudflare, Neon, claude.ai and ChatGPT and changes their settings |
| Never commits or pushes | Commits, tags and pushes in GitHub Desktop |

## Scope of each step

| Step | Deliverable | Key point |
| --- | --- | --- |
| 01 Hello World | Cloudflare Worker serving `/mcp` with `greet` and `get_time` tools | Stateless server, tested with the MCP Inspector |
| 02 Tool design | Notes tools (list, get, create, delete) backed by Workers KV | Clear descriptions, annotations, recoverable errors |
| 03 Resources and prompts | Notes exposed as `note://{id}` resources, plus one prompt | When to use a tool, a resource or a prompt |
| 04 Authorization | Sign-in with Better Auth and D1; notes scoped per user | Milestone: five-minute defence video |
| 05 Relational databases | Neon Postgres schema in 1NF, 2NF and 3NF with read-only tools | I create the Neon branches myself |
| 06 Neon production | Hyperdrive, a write tool, row-level security | One company can never see another company's data |

## Pre-submission checklist (11 Dec)

- [ ] Every completed step has its code, `claude.png`, `chatgpt.png`, `NOTES.md` (live URL at the top, reflection at the end) and tag
- [ ] No secrets committed (`.dev.vars` is git-ignored)
- [ ] Step 04 defence video linked in Step 04 `NOTES.md`
- [ ] Form completed: fork URL, last completed step, that step's live `/mcp` URL, defence video link
