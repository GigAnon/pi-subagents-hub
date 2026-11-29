import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerAgents } from "../src/agent-types.js";
import { createAgentTool } from "../src/tools/agent-tool.js";
import type { AgentConfig } from "../src/types.js";

/**
 * agent-tool-child-session.test.ts — the Agent tool's details name the pi
 * session the agent runs in, once it has one, so a client can link the call to
 * that session (openchamber-pi-connector nests it under the caller's).
 */

const CONFIG: AgentConfig = {
  name: "reviewer",
  displayName: "Reviewer",
  description: "Reviews",
  systemPrompt: "You review.",
  promptMode: "replace",
} as unknown as AgentConfig;

async function backgroundDetails(session: unknown, invocation?: unknown) {
  const manager = {
    takenHandles: () => new Set<string>(),
    spawn: vi.fn(() => "ag1"),
    getRecord: vi.fn(() => ({ id: "ag1", type: "reviewer", status: "running", handle: "reviewer", session, invocation })),
    awaitStartup: vi.fn(async () => {}),
    getMaxConcurrent: () => 5,
    listAgents: () => [],
  };
  const tool = createAgentTool({
    pi: { events: { emit: vi.fn() }, appendEntry: vi.fn() } as any,
    manager: manager as any,
    agentActivity: new Map(),
    widget: { setUICtx: vi.fn(), ensureTimer: vi.fn(), update: vi.fn() } as any,
    fleet: { ensureTimer: vi.fn(), update: vi.fn(), setUICtx: vi.fn() } as any,
    scheduler: { isActive: () => true } as any,
    foregroundHandoffs: new Map(),
    reloadCustomAgents: vi.fn(),
    getBackgroundByDefault: () => true,
    isGeneratedNamesEnabled: () => true,
    isSchedulingEnabled: () => false,
    isWorktreeIsolationEnabled: () => false,
    getDefaultJoinMode: () => "smart",
    resumeTurnLimit: () => undefined,
    startBackgroundResume: vi.fn(async () => undefined),
    joinTurnGroup: vi.fn(),
    resolveAgentRef: () => undefined,
    isShowCostEnabled: () => false,
    getToolDescriptionMode: () => "full",
  } as any);
  const ctx = {
    cwd: "/tmp/probe",
    model: undefined,
    modelRegistry: { find: () => undefined, getAvailable: () => [] },
    sessionManager: { getSessionId: () => "sess", getBranch: () => [] },
    ui: { notify: vi.fn() },
  } as any;
  const result = await tool.execute(
    "tc",
    { prompt: "run", description: "d", subagent_type: "reviewer", run_in_background: true },
    undefined,
    undefined,
    ctx,
  );
  return result.details as Record<string, unknown>;
}

const childSession = {
  sessionManager: { getSessionId: () => "child-id", getSessionFile: () => "/sessions/child.jsonl" },
};

describe("Agent tool details name the child's pi session", () => {
  beforeEach(() => registerAgents(new Map([["reviewer", CONFIG]])));
  afterEach(() => registerAgents(new Map()));

  it("carries the session id and file once the agent has a session", async () => {
    for (const invocation of [undefined, { modelName: undefined }]) {
      const details = await backgroundDetails(childSession, invocation);
      expect(details).toMatchObject({ childSessionId: "child-id", childSessionFile: "/sessions/child.jsonl" });
    }
  });

  it("leaves both out before the session exists, and the file out for an in-memory one", async () => {
    const before = await backgroundDetails(undefined);
    expect(before).not.toHaveProperty("childSessionId");
    expect(before).not.toHaveProperty("childSessionFile");

    const inMemory = await backgroundDetails({
      sessionManager: { getSessionId: () => "mem-id", getSessionFile: () => undefined },
    });
    expect(inMemory.childSessionId).toBe("mem-id");
    expect(inMemory).not.toHaveProperty("childSessionFile");
  });
});
