/**
 * GPT names in one family: Codex says "GPT-6.3-Astra" for one model and "GPT-6.1 Terra" for the next;
 * Sable reads "GPT-6.3 Astra", "GPT-6.1 Terra": the version on GPT with a hyphen, as OpenAI writes
 * "GPT-5", and the model's own name after a space ("GPT-5.3-Codex-Spark" → "GPT-5.3 Codex Spark").
 * One rule for the window (src/lib/models.ts) and the bridge's words (a CLI update's toast).
 */
export function gptName(name: string): string {
  const m = /^GPT-(\d+(?:\.\d+)*)-([A-Za-z][\w-]*)$/.exec(name);
  return m ? `GPT-${m[1]} ${m[2].replace(/-/g, ' ')}` : name;
}
