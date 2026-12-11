---
updated: 2026-12-11
---

# Study by voice with an agent

Review your decks by talking, without opening the app: the agent asks the cards due today, you
answer out loud in your own words, it judges the answer, explains what you missed with the book's
passage and records the grade. The review counts just like one done in the app: it moves the review
schedule and shows up in Insights.

!!! note "It ships with Plus"
    It uses the agent connection (MCP), which is part of **BookReader Plus** and is still in testing.

## What you need

1. An agent connected to your library: [Connect an AI agent](connect-an-agent.md).
2. With two permissions besides read:
    - **Write**, to record the reviews (and create a card if you find a gap).
    - **Text**, so the agent can read the book's passage when explaining a mistake.
3. A deck with cards: [Turn reading into review](turn-reading-into-review.md).

To actually talk, a client with voice: ChatGPT (voice mode with BookReader on in the conversation)
or any agent with voice input and output. It also works in text.

## The "estudio-por-voz" guide

BookReader ships a ready-made way to run the session, so the agent does not improvise it. It is
called **`estudio-por-voz`** ("study by voice"; the guide is in Spanish, the agent can run the session
in your language) and the MCP server offers it in three ways:

| Form | Who uses it | How |
| --- | --- | --- |
| **Skill** | Claude Code in the terminal (interactive session) | Shows in the `/` menu as `/bookreader:estudio-por-voz` |
| **MCP prompt** | Clients that show prompts | `estudio-por-voz`, with an optional `libro` (book) argument |
| **Resource** | Any client that reads resources | `skill://bookreader/estudio-por-voz/SKILL.md` |

In Claude Code it appears **twice** in the `/` menu: as a skill (`/bookreader:estudio-por-voz`) and
as a prompt (`estudio-por-voz (MCP)`). Same text; use either. Claude Code without an interactive
session (`claude -p`) and agents built on the Agent SDK do not load skills over MCP: there, ask for
the prompt.

ChatGPT and claude.ai do not load the skill, but the server tells them it exists. Just ask: "use
BookReader's study-by-voice guide".

## What the agent does in a session

1. **Picks what to review.** It asks for a book, a deck or everything. It fetches what is due today
   in your time zone in batches of ten: overdue cards first, then new ones. When a batch runs out,
   it asks for the next one without starting over.
2. **Asks.** It turns each card into a natural question (it never reads cloze syntax aloud) and
   waits, with no hints unless you ask.
3. **Judges the substance, not the wording.** If you are right, it says so in one sentence and adds
   any missing nuance. If you miss, it reads that card's passage from the book and explains it in
   two or three sentences, then asks you to say it again. The card comes back at the end.
4. **Records the grade** of your first attempt: again, hard, good or easy, with what you said, its
   verdict (complete, partial, missing the key idea) and one sentence on why.
5. **Wraps up** with a summary: how many you did, which you missed and which concept is hard for
   you. If a mistake shows something the deck does not cover, it proposes a new card.

## Example session

> **You:** Let's review today's cards for *Designing Data-Intensive Applications* out loud.
>
> **Agent:** You have 12 due: 7 overdue and 5 new. First: what does linearizability guarantee?
>
> **You:** That all replicas see the writes in the same order.
>
> **Agent:** Partly. That is total order; recency is missing. The book says that once a read returns
> a new value, all later reads return it too, as if there were a single copy. Can you put it in your
> own words?
>
> **You:** It behaves like a single copy: once anyone reads the new value, nobody sees the old one
> again.
>
> **Agent:** That's it. I'll ask it again at the end. Next…

## Where to see what you reviewed

- In the app, voice reviews count in **Insights** as practice, like written ones. They are left out
  of calibration (how often you are right when you say you know it), because there the grade comes
  from the agent.
- The agent can check your history with `get_attempts`: each voice attempt keeps what you said and
  the verdict.

## For agents: tools the guide uses

| Step | Tool | Key arguments |
| --- | --- | --- |
| The next batch | `next_cards` | `tzOffset` (minutes, like `Date#getTimezoneOffset`: −60 in winter and −120 in summer in mainland Spain), `n` (10 by default), and optionally `bookId` or `deckUid`; to continue, `cursor` = the previous `nextCursor` |
| Decks with due cards (to suggest one) | `list_decks` | `tzOffset` |
| Explain a mistake | `get_passage` | `bookId`, the card's `src` (`a1402` or `[[a1402]]`), `words` (50–1500, default 300) |
| Record the grade | `review_cards` | the card's `bookId` and `deckUid`, `tzOffset`, `reviews: [{uid, rating, reviewId, latencyMs, mode: "spoken", answer, verdict, comment}]`; try it first with `dry_run: true` |
| A new card | `add_cards` | with its `src` |

`rating` is again, hard, good or easy and drives the schedule. `verdict` is good, partial or wrong
and is kept in the history. `reviewId` is a unique id per review: repeating the call does not record
the review twice. Record only the first attempt at each card. `next_cards` no longer returns what you
graded, and a card you skipped does not come back in that pass. Studying does not need `list_books`.

## Next step

- [Connect an AI agent](connect-an-agent.md).
- [Turn reading into review](turn-reading-into-review.md).
