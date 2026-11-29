import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerAgents } from "../src/agent-types.js";
import { createAgentTool } from "../src/tools/agent-tool.js";
import type { AgentConfig } from "../src/types.js";

/**
 * agent-tool-generated-names.test.ts — an Agent call without `name` gets a
 * Docker-style name only while `generatedNames` is on; off, the agent goes by
 * its type-derived handle, and the result names that instead.
 */

const CONFIG: AgentConfig = {
  name: "reviewer",
  displayName: "Reviewer",
  description: "Reviews",
  systemPrompt: "You review.",
  promptMode: "replace",
} as unknown as AgentConfig;

function spawnUnnamed(generatedNames: boolean) {
  const spawn = vi.fn((_pi: unknown, _ctx: unknown, _type: string, _prompt: string, _options: any) => "ag1");
  const manager = {
    takenHandles: () => new Set<string>(),
    spawn,
    getRecord: vi.fn(() => ({
      id: "ag1",
      type: "reviewer",
      status: "running",
      handle: "reviewer-2",
      alias: spawn.mock.calls[0]?.[4]?.name,
    })),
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
    isGeneratedNamesEnabled: () => generatedNames,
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
  const result = tool.execute(
    "tc",
    { prompt: "run", description: "d", subagent_type: "reviewer", run_in_background: true },
    undefined,
    undefined,
    ctx,
  );
  return { spawn, result };
}

const text = (result: any) => result.content.map((c: { text: string }) => c.text).join("");

describe("Agent tool names for unnamed calls", () => {
  beforeEach(() => registerAgents(new Map([["reviewer", CONFIG]])));
  afterEach(() => registerAgents(new Map()));

  it("generates a Docker-style name while generatedNames is on", async () => {
    const { spawn, result } = spawnUnnamed(true);
    const out = text(await result);
    const name = spawn.mock.calls[0]?.[4]?.name;
    expect(name).toMatch(/^[a-z]+-[a-z]+$/);
    expect(spawn.mock.calls[0]?.[4]?.autoNamed).toBe(true);
    expect(out).toContain(`Agent Name: ${name}\n`);
  });

  it("leaves the agent unnamed when off, and the result names its handle", async () => {
    const { spawn, result } = spawnUnnamed(false);
    const out = text(await result);
    expect(spawn.mock.calls[0]?.[4]?.name).toBeUndefined();
    expect(out).toContain("Agent Name: reviewer-2\n");
    expect(out).toContain('resume: "reviewer-2"');
  });
});
