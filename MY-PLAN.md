# Maryam ka Plan: CCDV-F Bootcamp (Steps 00 to 06)

**Meri deadline: Jumeraat 11 Dec 2026.** Official deadline: Itwaar 13 Dec, 11:59 PM PKT (2 din buffer).
Form: https://forms.gle/u1m8F7UjDJxk3J9M6 (ek baar submit, phir edit ho sakta hai). Pull request kabhi nahi.

## Din ba din

| Din | Kaam | Khatam hone ki nishani |
| --- | --- | --- |
| Jumma 4 Dec | Step 00 commit, tag, push. Step 01 shuru | `step-00-done` tag GitHub par |
| Hafta 5 Dec | Step 01 mukammal + Step 02 | `step-01-done`, `step-02-done` |
| Itwaar 6 Dec | Step 03 resources aur prompts | `step-03-done` |
| Peer 7 Dec | Step 04 auth (D1 + Better Auth) | Local sign-in chal raha hai |
| Mangal 8 Dec | Step 04 deploy, screenshots, **defence video** | `step-04-done` |
| Budh 9 Dec | Step 05 Neon (normal forms) | `step-05-done` |
| Jumeraat 10 Dec | Step 06 Hyperdrive, writes, RLS | `step-06-done` |
| Jumeraat 11 Dec | Aakhri check aur form submit | Form submit ho gaya |

Agar koi din peeche reh jaye: Step 06 chhor sakte hain. Ek mazboot partial submission bhi select ho sakti hai.

## Har step ka tareeqa (har baar yahi 9 kaam)

1. **Plan:** Claude step ki README parh kar chhota plan deta hai. Main haan karti hoon.
2. **Code:** Claude code sirf `step-XX-.../` folder mein likhta hai (Step 02 se pichle step ka code copy karke).
3. **Install:** main PowerShell mein `npm install` chalati hoon.
4. **Local test:** `npx wrangler dev`, phir MCP Inspector se tools check karna.
5. **Samajhna:** Claude har file ko asaan alfaaz mein samjhata hai (judges sawal poochhenge).
6. **Deploy:** `npx wrangler deploy`. Secrets sirf `wrangler secret put` se.
7. **Connect:** claude.ai aur ChatGPT mein `/mcp` URL lagana, phir `claude.png` aur `chatgpt.png` screenshots lena.
8. **NOTES.md:** sab se upar live URL, aakhir mein 3 reflection lines apne alfaaz mein.
9. **GitHub Desktop:** diff dekhna, commit `step-XX: ...`, tag `step-XX-done`, Push origin.

## Kaun kya karta hai

| Claude | Maryam |
| --- | --- |
| Plan, code, NOTES.md ka dhancha, samjhana | Commands chalana (`npm install`, `wrangler dev/deploy/login/secret`) |
| Errors ka hal batana | Cloudflare, Neon, claude.ai, ChatGPT mein login aur settings |
| Kabhi commit ya push nahi | Commit, tag, push GitHub Desktop mein |

## Har step mein kya banega

| Step | Kya banega | Khaas baat |
| --- | --- | --- |
| 01 Hello World | Cloudflare Worker par `/mcp`, `greet` tool | Stateless server, Inspector se test |
| 02 Tool design | Notes tools (list, get, create, delete), Workers KV | Achhi descriptions, annotations, saaf errors |
| 03 Resources aur prompts | Notes `note://{id}` resource, ek prompt | Tool vs resource vs prompt ka farq |
| 04 Auth | Better Auth + D1 se sign-in, har user ke apne notes | Milestone: defence video (5 min) |
| 05 Neon | Postgres tables, 1NF/2NF/3NF, read-only tools | Neon branch main khud banaungi |
| 06 Neon production | Hyperdrive, write tool, row-level security | Ek company doosri ka data na dekh sake |

## Submit se pehle (11 Dec)

- [ ] Har mukammal step: code, `claude.png`, `chatgpt.png`, NOTES.md (URL upar, reflection neeche), tag
- [ ] Koi secret commit nahi hua (`.dev.vars` git mein nahi)
- [ ] Step 04 ki defence video ka link Step 04 NOTES.md mein
- [ ] Form: fork URL, aakhri step number, us step ka live `/mcp` URL, defence video link
