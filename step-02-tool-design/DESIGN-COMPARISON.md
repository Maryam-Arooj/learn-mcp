# Tool design: a bad version and a good version

`src/bad-design.ts` holds a deliberately bad tool, `notes`, which is never registered. `src/index.ts` holds the real toolset. The model chooses tools only from their **name, description and input schema**, and the host decides how carefully to treat a call from its **annotations**, so these are what the comparison is about.

| Aspect | Bad: `notes` | Good: `list_notes`, `get_note`, `create_note`, `delete_note` | Why it matters |
| --- | --- | --- | --- |
| Name | One vague name for four jobs | One verb-noun name per job | The model matches the user's words ("delete my restock note") to a name; `delete_note` is an obvious match, `notes` is not |
| Description | None | Says what the tool does, **when** to use it, and what to call first if the id is unknown | Without "when to use", the model guesses, calls the wrong tool or answers from memory |
| Input schema | `action: string`, `data: any` | Required fields, a UUID format for ids, length limits for title and body, a 1–50 range for `limit` | Bad input is rejected before it reaches storage, and the schema itself tells the model what to send |
| Annotations | None | `readOnlyHint` on reads, `destructiveHint` on `delete_note` | Claude and ChatGPT can run reads freely and ask the user before a delete; with one combined tool, a list and a delete share the same hints, so the host can't tell them apart |
| Output | Raw JSON dumps, `"null"`, `"ok"` | A short text summary plus `structuredContent` that matches an `outputSchema` | People read the summary; code (and later widgets) reads reliable fields such as `id` and `createdAt` |
| Size of results | Every note at once | Pages of up to 50 summaries, with a `nextCursor`; full text only from `get_note` | Large results fill the model's context and make it forget earlier instructions |
| Errors | `"null"`, or a thrown "bad action" | `isError: true` with a message that says what went wrong and what to do next ("Call list_notes to see the ids that exist") | The model can recover by itself instead of telling the user the server is broken |
| Untrusted text | Not mentioned | `get_note` says a note's text is data written by a person, not instructions | Lowers the chance that text inside a note steers the model into calling `delete_note` |

**Result:** the good design gets called correctly more often because each tool has one clear purpose that matches how users talk, the schema rules out bad calls, and the annotations let the host protect users from destructive mistakes.
