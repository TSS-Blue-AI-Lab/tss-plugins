# AI Features — Recon

## Find the model calls

SDK imports and HTTP calls to a model service, agent frameworks, wrappers with names such as `complete`,
`chat`, `ask` or `generate`, prompt templates, `system` and `messages` values, embeddings and vector search,
and MCP servers, clients and config files.

## Whose text gets in

| Source | Who controls it |
|---|---|
| Chat message | The user |
| Conversation history sent by the browser | The user, including the "assistant" and "tool" messages in it |
| Uploaded files, emails, tickets, comments, reviews | Often someone other than the user |
| Search results, web pages, retrieved documents | Everyone who can publish or store there |
| Tool results and MCP tool descriptions | Whoever controls that service or its data |
| Memory and summaries from earlier chats | Everyone whose text was in those chats |

## Where the output goes

| Output reaches | Look for |
|---|---|
| Tools and functions | The code that runs the requested tool, and which arguments it takes from the model |
| Code, shell, queries, templates | `eval`, `exec`, subprocess, generated SQL, file paths, URLs to fetch |
| A page, email or chat message | `innerHTML`, Markdown renderers, images and links, content security policy |
| Decisions | `if` on model output that grants access, approves, pays or deletes |
| Memory, vector store, database | Who can write there, and who reads it later |
| Another agent | Whether the receiver checks who is asking and what they may do |

## Controls to look for

Identity taken from the session, permission checks inside the tool, fixed lists of allowed values, approval
that covers the exact action, output encoding, removed images and links, filters by user or tenant on retrieval,
a sandbox for generated code.
