---
name: boilerlift-plan
description: "Writes the plan of an n8n workflow in the chat: a mermaid diagram of its nodes, then a short decision summary in a strict template (Goal, Scope, Out of scope, Nodes, Edge cases & rules, Open assumptions), from the decisions already settled in the conversation. Lists decisions, not steps. Use when boilerlift-ship needs the plan at the end of an interview, or when the user invokes /boilerlift-plan."
---

Turn the decisions already settled in this conversation into a diagram and a short decision summary, in the chat. Write only: do not open a new round of questions, and write no file.

Rules:

- **Settled decisions only.** Each line comes from the user's answers or from the project files. Anything you would have to guess goes under **Open assumptions**, never in another section.
- **The template is strict.** `boilerlift-ship` builds from it: keep the headings, their names and their order. Drop a section that would be empty, but never **Diagram**, **Goal** or **Nodes**.
- **Short.** One decision per bullet, concrete enough to check on the deployed workflow. The whole summary fits on one screen.
- **The diagram is the nodes.** One mermaid box per node of **Nodes**, with the same name, and one arrow per connection. Label an arrow when the node branches (`true`, `false`, `error`). Quote a label that holds punctuation: `A["Every day at 8:00"]`.
- **The sections are the subgraphs.** Group the boxes in one mermaid `subgraph` per section, titled with its number and its title: they become the boxes shown in n8n around the nodes, so the user approves them here. A section is a step a non-technical person would name. `src/workflows/AGENTS.md` (Shape) says how long a title can be and which nodes must share a section: follow it, or the workflow is refused later.
- **No secret.** Name each credential by its key, never by its value.
- **Exact text stays exact.** Copy a message, a subject line or a field name the user gave verbatim, in its language.

## Template

````markdown
## Diagram

```mermaid
flowchart LR
  subgraph S1["1. <section title>"]
    A["<trigger node>"]
  end
  subgraph S2["2. <section title>"]
    B["<node>"] --> C["<node>"]
  end
  A --> B
```

## Decisions

### Goal
<one or two sentences: what the workflow does, for whom>

### Scope
- Workflow: `src/workflows/<name>/<name>.workflow.ts`, titled `<title in n8n>`, on target `prod`
- Trigger: <what starts it>
- Inputs: <the data it receives>
- Services & credentials: <each service, with its credential key>
- Expected result: <what it produces, writes or sends, and where>

### Out of scope
- <what was excluded>

### Nodes
1. `<node name>` (<node type>): <what it does>
2. `<node name>` (Code node, `<functionName>` in `<name>.code.ts`, for all items | for each item): <what the function does>

### Edge cases & rules
- <each rule or failure case the interview settled>

### Open assumptions
- <anything left to your judgement>
````

## Example

For "Every morning, post yesterday's new Stripe customers in Slack":

````markdown
## Diagram

```mermaid
flowchart LR
  subgraph S1["1. Find the new customers"]
    A["Every day at 8:00"] --> B["List customers"]
  end
  subgraph S2["2. Tell the sales team"]
    C["Build message"] --> D["Post to Slack"]
  end
  B --> C
```

## Decisions

### Goal
Each morning, the sales channel in Slack gets the list of the customers Stripe created the day before.

### Scope
- Workflow: `src/workflows/daily-new-customers/daily-new-customers.workflow.ts`, titled `Daily new customers`, on target `prod`
- Trigger: every day at 8:00, Europe/Paris.
- Inputs: the Stripe customers created the day before.
- Services & credentials: Stripe (`stripe`), Slack (`slack`).
- Expected result: one message in `#sales` with each customer's name and email.

### Out of scope
- Customers deleted the same day.

### Nodes
1. `Every day at 8:00` (Schedule Trigger): runs at 8:00, Europe/Paris.
2. `List customers` (Stripe, credential `stripe`): the customers created yesterday.
3. `Build message` (Code node, `buildMessage` in `daily-new-customers.code.ts`, for all items): one line per customer, `<name> — <email>`.
4. `Post to Slack` (Slack, credential `slack`): posts the message to `#sales`.

### Edge cases & rules
- No new customer: post `No new customer yesterday.`
- A customer without a name: show the email alone.

### Open assumptions
- "Yesterday" is the previous calendar day in Europe/Paris.
````
