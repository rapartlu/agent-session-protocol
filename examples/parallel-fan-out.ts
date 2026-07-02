/**
 * Parallel fan-out example — agent-session-protocol
 *
 * When you have one expensive warm-up step (loading a large codebase, running
 * a test suite, scraping a set of URLs), you often want to run multiple
 * follow-on analyses in parallel without repeating that warm-up.
 *
 * Pattern:
 *   1. Run the warm-up as a parent task.
 *   2. Fork N child tasks from the parent's conversation_id.
 *   3. Each child inherits the parent's context and runs independently.
 *   4. Aggregate the results.
 *
 * Each child cannot interfere with its siblings or the parent. If one child
 * fails, the others continue.
 */

import {
  buildForkSpec,
  serialiseForkFrom,
  isExploratoryFork,
  type ForkDispatchOutcome,
} from "../src/index.js";

// ── Types (adapt to your own task system) ─────────────────────────────────

interface Task {
  id: string;
  prompt: string;
  fork_from: string | null; // stored as JSON string
}

interface TaskResult {
  task_id: string;
  fork_status: "forked" | "cold-fallback";
  output: string;
}

// ── Stub: your actual task runner ─────────────────────────────────────────

async function runTask(task: Task): Promise<TaskResult> {
  // Replace with your real dispatch + poll loop.
  console.log(`Running task ${task.id}: "${task.prompt.slice(0, 60)}..."`);
  await new Promise((r) => setTimeout(r, 50)); // simulated latency
  return {
    task_id: task.id,
    fork_status: "forked",
    output: `[result of ${task.id}]`,
  };
}

async function startWarmUpTask(prompt: string): Promise<ForkDispatchOutcome> {
  // Replace with your real dispatch call.
  console.log(`Starting warm-up: "${prompt}"`);
  return {
    conversation_id: "01JWWARMUP00000000000000001",
    fork_status: "forked",
    forked_at: new Date().toISOString(),
  };
}

// ── Main: run warm-up, then fan out ───────────────────────────────────────

async function analyseCodebase(repoPath: string): Promise<void> {
  // Step 1: Run the warm-up (e.g. load and index the full codebase).
  // This is the expensive step we want to share across children.
  const warmUp = await startWarmUpTask(
    `Load and index all TypeScript files in ${repoPath}. ` +
    `Do not produce any output yet — just warm the session.`,
  );

  console.log(`Warm-up complete. Parent session: ${warmUp.conversation_id}`);

  // Step 2: Define the parallel analyses we want to run.
  const analyses = [
    {
      id: "task-security",
      prompt: "Find security vulnerabilities (SQL injection, unvalidated input, hardcoded secrets).",
      label: "parallel-subtask",
    },
    {
      id: "task-perf",
      prompt: "Identify performance hotspots (N+1 queries, synchronous I/O on hot paths).",
      label: "parallel-subtask",
    },
    {
      id: "task-types",
      prompt: "Find any unsafe `as` casts or `any` types that should be tightened.",
      label: "parallel-subtask",
    },
    {
      id: "task-ab-refactor",
      prompt: "Propose two alternative module structures for the auth layer. Rationale only — no code.",
      label: "ab-exploration",
    },
  ];

  // Step 3: Create forked tasks from the warm parent session.
  const tasks: Task[] = analyses.map((a) => {
    const forkSpec = buildForkSpec(warmUp.conversation_id, a.label);
    return {
      id: a.id,
      prompt: a.prompt,
      fork_from: serialiseForkFrom(forkSpec),
    };
  });

  // Step 4: Run all forked tasks in parallel.
  console.log(`Dispatching ${tasks.length} forked tasks...`);
  const results = await Promise.all(tasks.map((t) => runTask(t)));

  // Step 5: Aggregate — treat exploratory forks differently.
  const concrete = results.filter((r) => {
    const analysis = analyses.find((a) => a.id === r.task_id)!;
    return !isExploratoryFork(analysis.label);
  });

  const exploratory = results.filter((r) => {
    const analysis = analyses.find((a) => a.id === r.task_id)!;
    return isExploratoryFork(analysis.label);
  });

  console.log("\n── Concrete findings (scored for implementation) ──");
  concrete.forEach((r) => {
    console.log(`${r.task_id} [${r.fork_status}]: ${r.output}`);
  });

  console.log("\n── Exploratory findings (scored for insight) ──");
  exploratory.forEach((r) => {
    console.log(`${r.task_id} [${r.fork_status}]: ${r.output}`);
  });
}

// Run
analyseCodebase("./my-project").catch(console.error);
