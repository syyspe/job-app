# MCP server

<!-- sources: mcp/ -->

Up: [architecture](../../architecture.md) · Index: [content plan](../../content-plan.md)

## Purpose

Lets Claude Desktop work with the tracker: read and file applications, handle
attachments, answer a draft's questions and hand over ads. It is a stdio
process that calls the HTTP API as one user. It opens no database and holds no
rules of its own beyond clearer error messages.

It isn't the `search_profile` server, which is in
[profile-corpus](../profile-corpus/README.md).

## Where to look

| Task or question | Go to |
|---|---|
| Add or change a tool | The matching file in `mcp/tools/`; see [Adding a tool](#adding-a-tool) |
| Login, cookies, API errors | `@file mcp/lib/client.ts` |
| How a local file is read and typed | `@file mcp/lib/files.ts` |
| The shape of a tool's answer | `@file mcp/lib/results.ts` |
| Set it up in Claude Desktop | [README](../../../README.md), "Claude Desktop (MCP)" |

## The tools

| File | Tools |
|---|---|
| `mcp/tools/applications.ts` | `list_applications`, `get_application`, `create_application`, `update_application`, `archive_application` |
| `mcp/tools/attachments.ts` | `attach_file`, `read_attachment`, `replace_attachment`, `delete_attachment` |
| `mcp/tools/questions.ts` | `list_open_questions`, `answer_questions` |
| `mcp/tools/ads.ts` | `list_ads`, `get_ad`, `handover_ad`, `dismiss_ad` |

Left out: deleting an application, editing attachment text directly, managing
users, and starting runs.

## A tool call, end to end

`update_application` with an id and a new status:

1. The SDK checks the arguments against the tool's zod schema.
2. The handler fetches the application. The API has no route for a single one,
   so `fetchApplication` reads the whole list and picks it, or throws
   `no application with id …`.
3. It merges the given fields over the stored ones, because `PUT` replaces all
   seven. `checkDateApplied` explains a missing date before the API refuses it.
4. `client.sendJson` sends the request with the session cookie. The first
   request logs in. A 401 later on means logging in again and trying once more.
5. The answer goes back as JSON text. `read_attachment` instead returns text
   files as text and anything else as an embedded file.

## Rules

- **Never write to stdout.** It is the JSON-RPC channel. Diagnostics go to
  `console.error`.
- **Fail by throwing.** The SDK turns the error into what the user reads, so
  write the message for them.
- **Import only `server/types.ts`** from outside `mcp/`: the types, `STATUSES`
  and `AD_STATES`.
- **Ad text is untrusted.** `get_ad`'s description tells the model not to follow
  instructions in it. Keep that when editing it.

### Adding a tool

Write a `register…` function in the file for its group and call it from that
file's `register*Tools`. A new group is a new file, wired in
`@file mcp/server.ts`. Describe every field: the description is all the model
has to go on.

## Gotchas

- **Restart Claude Desktop after a change.** It keeps the tool list of the
  process it started.
- **File paths are read where this process runs**, by `attach_file` and
  `replace_attachment`. The type comes from a short list of extensions; others
  are uploaded as `application/octet-stream`.
- **An update can lose a change made at the same moment**, since it reads, merges
  and writes everything back.
- `create_application` defaults to status `applied`, which needs a date.

## Tests

A test beside each tool file, against the real API through
`mcp/test/harness.ts`; `mcp/lib/client.test.ts` and `files.test.ts`. A server
change that breaks a tool fails here. `mcp/server.test.ts` pins the list of
tools, and `mcp/index.test.ts` the exit when a variable is missing.

## Related

- [applications](../applications/README.md), [ad-inbox](../ad-inbox/README.md) —
  the routes behind the tools
- [api-core](../api-core/README.md#errors) — the errors it passes on
