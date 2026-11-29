import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";

const run = promisify(execFile);

const ThreadShow = z.object({
  thread: z.object({ activeRunId: z.string().nullable() }),
  messages: z.array(z.object({ role: z.string(), runId: z.string().nullable(), text: z.string() })),
});

export type Progress = { state: "waiting" | "working" | "failed"; text: string };

const SendResult = z.object({ runId: z.string() });

export const PROMPT_START = "Pencil annotation from the iPad";

const CACHE_MS = 1500;

export function t3Thread(bin: string, threadId: string) {
  let cached: { at: number; show: Promise<z.infer<typeof ThreadShow>> } | null = null;

  const show = () => {
    if (!cached || Date.now() - cached.at > CACHE_MS) {
      const show = run(bin, ["thread", "show", threadId, "--json", "--messages", "40"]).then(({ stdout }) =>
        ThreadShow.parse(JSON.parse(stdout)),
      );
      cached = { at: Date.now(), show };
    }
    return cached.show;
  };

  return {
    async send(message: string): Promise<string | null> {
      const { stdout } = await run(bin, ["thread", "send", threadId, message, "--json"]);
      console.log(`t3 thread send: ${stdout.trim()}`);
      const parsed = SendResult.safeParse(JSON.parse(stdout));
      return parsed.success ? parsed.data.runId : null;
    },

    async idle(): Promise<boolean> {
      return (await show()).thread.activeRunId === null;
    },

    async progress(jobId: string, knownRunId: string | null): Promise<Progress> {
      const { thread, messages } = await show();
      const runId =
        knownRunId ??
        messages.find((m) => m.role === "user" && m.text.startsWith(PROMPT_START) && m.text.includes(jobId))?.runId;
      if (!runId) return { state: "waiting", text: "Queued behind the agent's current task." };
      const inRun = messages.filter((m) => m.runId === runId);
      if (thread.activeRunId !== runId && inRun.length === 0) return { state: "waiting", text: "Sent. Waiting for the agent to start." };
      if (thread.activeRunId !== runId) return { state: "failed", text: "The agent finished without writing a summary." };
      const said = inRun.filter((m) => m.role === "assistant").at(-1)?.text;
      return { state: "working", text: said ? firstSentence(said) : "Reading your note…" };
    },
  };
}

function firstSentence(text: string) {
  const flat = text.replaceAll("\n", " ").trim();
  const end = flat.indexOf(". ");
  const sentence = end === -1 ? flat : flat.slice(0, end + 1);
  return sentence.length > 140 ? `${sentence.slice(0, 139)}…` : sentence;
}
