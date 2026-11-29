import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";

const run = promisify(execFile);

const ThreadShow = z.object({
  messages: z.array(z.object({ role: z.string(), runId: z.string().nullable(), text: z.string() })),
});

export type Progress = { state: "waiting" | "working"; text: string };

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
    send: (message: string) => run(bin, ["thread", "send", threadId, message]).then(() => undefined),

    async progress(jobId: string): Promise<Progress> {
      const { messages } = await show();
      const runId = messages.find((m) => m.role === "user" && m.text.includes(jobId))?.runId;
      if (!runId) return { state: "waiting", text: "Queued behind the agent's current task." };
      const said = messages.filter((m) => m.role === "assistant" && m.runId === runId).at(-1)?.text;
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
