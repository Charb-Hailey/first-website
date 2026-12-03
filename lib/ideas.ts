export const IDEA_STATUSES = ["someday", "planned", "tried"] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

export const STATUS_LABEL: Record<IdeaStatus, string> = {
  someday: "Someday",
  planned: "Planned",
  tried: "Tried",
};

export const STATUS_STYLE: Record<IdeaStatus, string> = {
  someday: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
  planned: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
  tried: "bg-green-500/10 text-green-700 dark:text-green-300",
};

export function isStatus(v: unknown): v is IdeaStatus {
  return typeof v === "string" && (IDEA_STATUSES as readonly string[]).includes(v);
}

/** "Follow-up, cell culture,  follow-up" -> ["follow-up", "cell culture"] */
export function parseTags(input: unknown): string[] {
  if (typeof input !== "string") return [];
  const seen = new Set<string>();
  for (const raw of input.split(",")) {
    const tag = raw.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 30);
    if (tag) seen.add(tag);
    if (seen.size >= 10) break;
  }
  return [...seen];
}
