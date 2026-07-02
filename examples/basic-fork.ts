/**
 * Basic fork example — agent-session-protocol
 *
 * Shows the minimal pattern for dispatching a task that forks from a
 * previously warmed agent session. The fork means the new agent inherits
 * the parent's context (tool state, file state, model context) without
 * re-running the warm-up steps.
 *
 * This is framework-agnostic. Swap the stubbed `dispatch` and
 * `sessionCoordinator` with your own implementations.
 */

import {
  buildForkSpec,
  isValidForkConversationId,
  parseForkFrom,
  type DispatchOptionsWithFork,
  type ForkDispatchOutcome,
} from "../src/index.js";

// ── 1. Validate an existing conversation_id before using it as a fork parent ──

const parentSessionId = "01JWXYZ0000000000000000000"; // ULID from a prior run

if (!isValidForkConversationId(parentSessionId)) {
  throw new Error(`Bad conversation_id: ${parentSessionId}`);
}

// ── 2. Build the fork spec ─────────────────────────────────────────────────

const forkSpec = buildForkSpec(
  parentSessionId,
  "parallel-subtask", // or "immune-seed" | "ab-exploration" | any ≤32-char string
);

console.log("Fork spec:", JSON.stringify(forkSpec, null, 2));
// {
//   "conversation_id": "01JWXYZ0000000000000000000",
//   "fork_label": "parallel-subtask"
// }

// ── 3. Include it in your dispatch payload ─────────────────────────────────

const dispatchOptions: DispatchOptionsWithFork = {
  fork_from: forkSpec,
  // ... your other dispatch fields (timeout, model, etc.)
};

// Your dispatcher passes this to the session coordinator, which:
// 1. Looks up the warm parent session by conversation_id
// 2. Clones the session state into a new independent child session
// 3. Returns the new child's conversation_id and fork outcome
async function dispatch(
  agentName: string,
  message: string,
  options: DispatchOptionsWithFork,
): Promise<ForkDispatchOutcome> {
  // Replace with your actual session coordinator call.
  // Example: return sessionCoordinator.send(agentName, message, options);
  console.log(`Dispatching "${message}" to ${agentName}`, options);
  return {
    conversation_id: "01JWNEW0000000000000000001",
    fork_status: "forked",
    forked_at: new Date().toISOString(),
  };
}

const outcome = await dispatch(
  "code-reviewer",
  "Review auth.ts for security issues",
  dispatchOptions,
);

console.log("Fork outcome:", outcome);
// {
//   "conversation_id": "01JWNEW0000000000000000001",
//   "fork_status": "forked",
//   "forked_at": "2026-07-02T10:00:00.000Z"
// }

// ── 4. Persist the fork metadata with the task record ─────────────────────

// Store the serialised fork spec alongside the task so you can trace lineage.
// parseForkFrom is the safe deserialiser for reading it back.
const storedRecord = {
  task_id: "task-456",
  conversation_id: outcome.conversation_id,
  fork_from: JSON.stringify(forkSpec), // persisted as JSON string
};

const recovered = parseForkFrom(storedRecord.fork_from);
console.log("Recovered fork metadata:", recovered);
// { conversation_id: "01JWXYZ0000000000000000000", fork_label: "parallel-subtask" }
