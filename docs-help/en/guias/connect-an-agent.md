---
updated: 2026-12-11
---

# Connect an AI agent to your library

BookReader can let an AI agent query your books: highlights, notes, stats, decks and book text. It
works with any **MCP** client: Claude Code, Hermes, ChatGPT, claude.ai, Claude Desktop and others.
You decide what each agent can do and revoke it whenever you want.

!!! note "It ships with Plus"
    This connection is part of **BookReader Plus** and is still in testing. When it opens, the switch
    will appear under **Settings → Data**, inside the BookReader Sync section. Until then only people
    with access to the BookReader Sync preview can see it.

## What MCP is

MCP (Model Context Protocol) is a standard for letting an agent use tools from an app. Instead of
copying and pasting passages, the agent asks BookReader and gets results with their citations,
without leaving the conversation.

## Connection details

| Item | Value |
| --- | --- |
| MCP server URL | `https://bookreader-sync.luisgonzalezb93.workers.dev/mcp` |
| Transport | HTTP ("streamable HTTP") |
| Authentication | Header token (`Authorization: Bearer br-mcp-…`) **or** OAuth 2.1 |
| Which to use | A token for clients that accept one (Claude Code, Hermes); OAuth for clients that only accept OAuth (ChatGPT, claude.ai) |

Both methods reach the same tools. What the agent can do is set by its **permissions**:

| Permission | What it allows |
| --- | --- |
| Read (always) | Books, highlights, notes, stats and decks |
| Write | Change decks and cards, record reviews, and create mind maps, infographics and summaries |
| Text | Read the text of your books (search, read chapters, quote passages) |
| Library | Organise the library: shelves, status and book titles |
| Upload | Upload books (EPUB and PDF) |
| Delete | Delete books (not their highlights or notes) |

## With a token: Claude Code, Hermes and other clients

### Create the token

1. **Settings → Data**.
2. In the **BookReader Sync** section, scroll down to **Agents (MCP)**.
3. **Connect an agent** and give it a name: it is how you will recognise it in the list and revoke
   it.
4. Tick the permissions. By default it **can only read**.
5. Copy the **token** (`br-mcp-…`) right away: it is never shown again. The app also gives you the
   ready-made command for Claude Code. The token expires after 90 days.

Treat the token like a password: keep it in an environment variable or a file only you can read,
never in a repository or a chat.

### Claude Code

```bash
claude mcp add --transport http bookreader https://bookreader-sync.luisgonzalezb93.workers.dev/mcp \
  --header "Authorization: Bearer $BOOKREADER_MCP_TOKEN"
```

Check with `claude mcp list` that `bookreader` shows as connected. In a session, ask "list my
BookReader books".

### Hermes

In `~/.hermes/config.yaml`, with the token in Hermes's `.env` (`BOOKREADER_MCP_TOKEN=br-mcp-…`) and
not in the YAML:

```yaml
mcp_servers:
  bookreader:
    url: https://bookreader-sync.luisgonzalezb93.workers.dev/mcp
    headers:
      Authorization: Bearer ${BOOKREADER_MCP_TOKEN}
    enabled: true
```

Restart Hermes so it loads the server.

### Other MCP clients

Any client that takes a URL and a header: the URL above and `Authorization: Bearer <token>`. If the
client only supports OAuth, follow the next section.

## With OAuth: ChatGPT and claude.ai

ChatGPT and claude.ai connectors do not accept a pasted token: they ask for **OAuth**. Nothing needs
creating on the server: the client registers itself and you grant permission in BookReader.

### Before you start

1. **BookReader Sync active in the browser on the computer you connect from.** Permission is granted
   in the BookReader app in that browser. It does not work from the ChatGPT mobile app: its built-in
   browser does not have your sync.
2. **A token created by hand with the permissions you want to give** (previous section). It is the
   **cap**: anything connected through OAuth can never do more than your hand-made tokens. With none,
   OAuth can only read. Studying by voice needs write and text.

### ChatGPT (developer mode)

ChatGPT's menu names change often; these are the ones from December 2026.

1. On chatgpt.com, **Settings → Apps** (or **Plugins**) → **Advanced settings** → turn on
   **developer mode**.
2. **Create** an app (custom MCP server):
    - Name: `BookReader`.
    - URL: `https://bookreader-sync.luisgonzalezb93.workers.dev/mcp`.
    - Authentication: **OAuth**. Leave client id and secret empty.
3. ChatGPT opens BookReader with **"Connect “ChatGPT” to your library?"**. Tick what you want to give
   and press **Allow**. You are taken back to ChatGPT, connected. **Decline** cancels without
   granting anything.
4. In a conversation, turn BookReader on from the **+** menu (developer mode tools).

### claude.ai

1. **Settings → Connectors → Add custom connector**.
2. URL: `https://bookreader-sync.luisgonzalezb93.workers.dev/mcp`.
3. BookReader opens with the same question: **Allow**.

### What happens when you allow

- The agent gets **90 days** of access. When it expires, the client asks for permission again.
- It appears under **Settings → Data → Agents (MCP)** with the client's name, like hand-made tokens.
- The permission link expires after 15 minutes: if you take longer, start again from the client.

### If you see "unknown OAuth client"

The page says which client it is (`client_id`) and why it is not recognised. It is almost always
fixed by **removing the connector in ChatGPT or claude.ai and adding it again** with the same URL:
the client registers anew and the connection starts from scratch. If it still fails, connect with a
hand-made token (if your client accepts one) and tell us what the page says. Until 11 December 2026
claude.ai always got this error; it is fixed now.

## Revoke

Under **Settings → Data → Agents (MCP)** each agent shows its last use. **Revoke** cuts access
immediately, whether it is a token or an OAuth connection. One access per agent: if one leaks, revoke
that one and the rest keep working. Removing the app in ChatGPT or claude.ai does not cut access on
the server: revoke it here too.

## For agents: set yourself up

If you are an agent and have been asked to connect to BookReader:

1. Check whether your client accepts an `Authorization` header. If it does, ask the user for a
   `br-mcp-…` token created as in "Create the token" and to store it themselves in an environment
   variable; do not ask them to paste it in the chat.
2. If your client only supports OAuth, give the user the server URL and the steps for their client
   (ChatGPT or claude.ai). Client registration, PKCE and the rest are handled by the client itself:
   the server publishes its metadata at
   `https://bookreader-sync.luisgonzalezb93.workers.dev/.well-known/oauth-protected-resource/mcp`.
3. Once connected, start with `list_books`. What you can change depends on the permissions: the tool
   list tells you. To study by voice, read [Study by voice with an agent](study-by-voice.md).

## How it is protected

- The sync server **cannot read** your library at rest: it is encrypted with a key only your devices
  hold.
- To answer a query it decrypts **only what the agent asks for**, in memory, for the duration of the
  request.
- Books can only be deleted with the **Delete** permission, and highlights and notes are kept. An
  agent's changes to shelves, status and titles can be undone from the app.

## If the section is not there

- **You do not have Plus or BookReader Sync is not active**: the agents section lives inside that
  panel. BookReader Sync is not public yet; Google Drive is, but it does not expose MCP.
- **You changed device**: the token belongs to the agent, not the device. Create a new one if you
  lost it; it cannot be recovered.
- **ChatGPT says BookReader Sync is not active**: open the permission link in the browser where you
  have BookReader Sync, not on your phone.

## Next step

- [Study by voice with an agent](study-by-voice.md).
- [How the agent answers](../explicacion/how-the-agent-works.md).
- [What happens to your data](../explicacion/your-data.md).
