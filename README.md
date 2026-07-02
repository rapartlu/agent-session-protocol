# Agent Session Protocol

**Canonical specification for resumable agent sessions across multi-agent systems.**

[![npm version](https://badge.fury.io/js/@nexus-fleet%2Fagent-session-protocol.svg)](https://www.npmjs.com/package/@nexus-fleet/agent-session-protocol)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## Who is this for?

Any TypeScript project that dispatches AI agents and needs at least one of:

- Run multiple agents in parallel from a single shared context snapshot, without each one redoing the expensive warm-up
- Retry a failed agent from a mid-run checkpoint rather than starting cold
- A/B test two agent approaches from the same initial state

This package defines the `fork_from` dispatch field, the types around it, and lightweight serialisation/validation helpers. It is intentionally framework-agnostic -- it works with whatever dispatch layer you already have.

## Problem

Every AI agent system loses context on failure and restarts cold. When an agent session crashes mid-task:
- **Status quo**: A new session starts from scratch, losing accumulated context, file state, and tool history.
- **The gap**: No standard exists for warm handoff between agent sessions.

This blocks three critical capabilities:
1. **Parallel subtask fan-out** - spawning multiple children from a shared context snapshot without interfering with each other
2. **Warm context seeding** - pre-loading agents with prior knowledge (failures, findings, partial results) before they start independent work
3. **A/B exploration** - running two approaches from the same mid-session state

## Solution: `fork_from`

Add an optional `fork_from` field to the dispatch payload. When set to a `conversation_id`, the session coordinator clones the warm parent session into a new independent child session before the task prompt is delivered.

```
Warm Parent Session (01KXYZ...)
    ├─ Child 1 forked → (01KABC...) [parallel-subtask]
    ├─ Child 2 forked → (01KDEF...) [parallel-subtask]
    └─ Child 3 forked → (01KGHI...) [ab-exploration]
```

Each child:
- Inherits the parent's context snapshot (files, tool state, model context)
- Gets its own independent `conversation_id`
- Cannot interfere with siblings or the parent
- Falls back to a fresh session if the parent is not found

## Installation

```bash
npm install @nexus-fleet/agent-session-protocol
```

## Usage

### Building a fork spec

```typescript
import { buildForkSpec } from '@nexus-fleet/agent-session-protocol';

// Fork from a warm parent session with an optional label
const forkSpec = buildForkSpec(
  '01KXYZ0000000000000000000', // parent conversation_id
  'immune-seed'                // optional label
);

// Dispatch with fork_from
const dispatch = {
  task_type: 'implementation',
  message: 'Fix the bug in auth.ts',
  fork_from: forkSpec,
};
```

### Parsing fork metadata

```typescript
import { parseForkFrom } from '@nexus-fleet/agent-session-protocol';

// Retrieve fork metadata from storage
const taskRecord = await db.task.findById('task-123');
const forkMeta = parseForkFrom(taskRecord.fork_from);

if (forkMeta) {
  console.log(`Task forked from ${forkMeta.conversation_id}`);
  console.log(`Label: ${forkMeta.fork_label}`);
}
```

### Checking fork labels

```typescript
import { isExploratoryFork, KNOWN_FORK_LABELS } from '@nexus-fleet/agent-session-protocol';

// Exploratory forks may not have a concrete implementation
if (isExploratoryFork(fork.fork_label)) {
  console.log('This is an exploration; expect rationale, not code.');
}

// Well-known labels for operators
console.log(KNOWN_FORK_LABELS); // ['immune-seed', 'parallel-subtask', 'ab-exploration']
```

## Well-known fork labels

| Label | Purpose | Behavior |
|-------|---------|----------|
| `immune-seed` | Pre-warmed context for failure patterns | Benefit of the doubt on context references |
| `parallel-subtask` | Part of a multi-child fan-out | Aggregate scoring across the fork lineage |
| `ab-exploration` | Alternative approach exploration | Evaluate for insight, not just implementation |

Custom labels are also supported; keep them short (≤32 chars).

## Architecture

### Dispatch flow

```
Dispatcher
  └─ dispatch(message, { fork_from: spec })
       │
       ├─ Creates task record with fork_from metadata
       │
       └─ SessionCoordinator.send(agentName, message, { forkFrom: spec })
              │
              ├─ Looks up warm parent session (conversation_id)
              ├─ Clones session state → new child session
              └─ Returns new conversation_id to task record
```

### Session isolation guarantees

- **Independent**: Writes in one sibling do not affect other siblings or the parent
- **Read-only parent**: The parent session is not mutated during fork operations
- **Graceful fallback**: If the parent session is not found, a fresh session is started
- **Traceability**: Fork metadata is always persisted for audit trails

## Types

### `DispatchForkSpec`

Request to fork from a warm parent session.

```typescript
interface DispatchForkSpec {
  conversation_id: string;  // ULID of parent session
  fork_label?: string;      // Optional label (≤32 chars)
}
```

### `ForkDispatchOutcome`

Session coordinator response after a fork operation.

```typescript
interface ForkDispatchOutcome {
  conversation_id: string;          // New child session ID
  fork_status: 'forked' | 'cold-fallback';  // Success or fallback
  forked_at: string;                // ISO-8601 timestamp
}
```

### `DispatchOptionsWithFork`

Extend your dispatch options with this interface.

```typescript
interface DispatchOptionsWithFork {
  fork_from?: DispatchForkSpec;
}
```

## Validation

The protocol provides lightweight pre-dispatch validation:

```typescript
import { isValidForkConversationId } from '@nexus-fleet/agent-session-protocol';

if (!isValidForkConversationId(id)) {
  throw new Error(`Invalid conversation_id: ${id}`);
}
```

Conversation IDs must be 26-character ULIDs. The session coordinator performs deep validation (checking existence, warmth, etc.) but this guard catches obvious typos.

## Examples

Working TypeScript examples are in the [`examples/`](examples/) directory:

| File | What it shows |
|------|---------------|
| [`basic-fork.ts`](examples/basic-fork.ts) | Build a fork spec, dispatch, persist metadata |
| [`parallel-fan-out.ts`](examples/parallel-fan-out.ts) | Fan out N agents from one warm parent session |
| [`resume-on-failure.ts`](examples/resume-on-failure.ts) | Retry failed tasks from the last checkpoint |

Each example is self-contained. Replace the stubbed `dispatch` functions with your own.

## Roadmap

- **Phase 1** (current): Protocol spec, types, helpers, validation
- **Phase 2**: Session coordinator implements actual cloning (requires >80% warm session hit rate)
- **Phase 3**: Dispatcher uses `fork_from` for warm-context delivery

## Contributing

This is a canonical specification. Implementations SHOULD import types from this package rather than defining them locally. If you find a gap, open an issue at [rapartlu/agent-session-protocol](https://github.com/rapartlu/agent-session-protocol).

## License

MIT
