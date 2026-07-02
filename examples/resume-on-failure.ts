/**
 * Resume-on-failure example — agent-session-protocol
 *
 * Long-running agent tasks fail. When they do, the default is to start cold —
 * the new agent loads no context and repeats the same exploratory steps.
 *
 * With fork_from, you can fork the new attempt from the last successful
 * checkpoint. The new agent picks up where the previous one left off.
 *
 * Pattern:
 *   1. Store the conversation_id for every task you start.
 *   2. On failure, look up the last known-good conversation_id.
 *   3. Dispatch the retry with fork_from pointing at that session.
 *   4. The session coordinator delivers the new task into a warm clone.
 *
 * The forked session inherits all prior context: files opened, tools run,
 * intermediate notes. The new task prompt should describe what still remains.
 */

import {
  buildForkSpec,
  parseForkFrom,
  isValidForkConversationId,
  type TaskForkFrom,
} from "../src/index.js";

// ── Types (adapt to your own persistence layer) ────────────────────────────

interface TaskRecord {
  id: string;
  status: "pending" | "running" | "completed" | "failed";
  prompt: string;
  conversation_id: string | null;
  fork_from: string | null; // stored as JSON string
  retry_count: number;
  created_at: string;
  updated_at: string;
}

// ── Stub: task DB (replace with your real persistence) ────────────────────

const taskDb = new Map<string, TaskRecord>();

function saveTask(record: TaskRecord): void {
  taskDb.set(record.id, { ...record });
}

function getTask(id: string): TaskRecord | null {
  return taskDb.get(id) ?? null;
}

// ── Stub: your actual agent runner ────────────────────────────────────────

async function runAgentTask(
  prompt: string,
  forkFrom: TaskForkFrom,
): Promise<{ conversation_id: string; success: boolean }> {
  const forkSpec = forkFrom ? buildForkSpec(forkFrom.conversation_id, forkFrom.fork_label) : null;
  console.log(
    `Running task${forkSpec ? ` (forked from ${forkSpec.conversation_id})` : " (fresh)"}:`,
    prompt.slice(0, 80),
  );

  // Replace with your real dispatch call.
  const newConversationId = `01JW${Date.now().toString(36).toUpperCase().padStart(22, "0")}`;
  const success = Math.random() > 0.3; // simulated 70% success rate

  return { conversation_id: newConversationId, success };
}

// ── Main: run task with automatic warm retry ───────────────────────────────

async function runWithWarmRetry(
  taskId: string,
  prompt: string,
  maxRetries = 3,
): Promise<void> {
  // Initialise the task record.
  const now = new Date().toISOString();
  let record: TaskRecord = {
    id: taskId,
    status: "pending",
    prompt,
    conversation_id: null,
    fork_from: null,
    retry_count: 0,
    created_at: now,
    updated_at: now,
  };
  saveTask(record);

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    // Determine fork_from for this attempt.
    // First attempt: no fork (fresh start).
    // Subsequent attempts: fork from the last attempt's session.
    let forkFrom: TaskForkFrom = null;

    if (attempt > 0 && record.conversation_id) {
      if (isValidForkConversationId(record.conversation_id)) {
        forkFrom = { conversation_id: record.conversation_id, fork_label: "parallel-subtask" };
        console.log(`Attempt ${attempt + 1}: forking from ${record.conversation_id}`);
      } else {
        console.log(`Attempt ${attempt + 1}: prior session id invalid, starting fresh`);
      }
    }

    // Update status.
    record = { ...record, status: "running", retry_count: attempt, updated_at: new Date().toISOString() };
    saveTask(record);

    // Run the task.
    const result = await runAgentTask(prompt, forkFrom);

    // Persist the new conversation_id (the checkpoint for the next retry).
    record = {
      ...record,
      conversation_id: result.conversation_id,
      fork_from: forkFrom ? JSON.stringify(forkFrom) : null,
      updated_at: new Date().toISOString(),
    };

    if (result.success) {
      record = { ...record, status: "completed" };
      saveTask(record);
      console.log(`Task ${taskId} completed on attempt ${attempt + 1}.`);
      console.log(`Final session: ${record.conversation_id}`);
      return;
    }

    console.log(`Attempt ${attempt + 1} failed. Will retry${attempt < maxRetries ? " with warm fork" : ""}.`);
    record = { ...record, status: attempt < maxRetries ? "pending" : "failed" };
    saveTask(record);
  }

  console.error(`Task ${taskId} failed after ${maxRetries + 1} attempts.`);

  // Show the stored fork lineage for debugging.
  const final = getTask(taskId);
  if (final?.fork_from) {
    const parsed = parseForkFrom(final.fork_from);
    console.error("Last fork metadata:", parsed);
  }
}

// Run
runWithWarmRetry(
  "task-001",
  "Analyse all TypeScript files in ./src for unused exports. " +
  "Start by enumerating all exported symbols, then check each one for imports.",
).catch(console.error);
