export const IDEA_STATUSES = ["someday", "planned", "tried"] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

export const STATUS_LABEL: Record<IdeaStatus, string> = {
  someday: "Someday",
  planned: "Planned",
  tried: "Tried",
};

export const STATUS_STYLE: Record<IdeaStatus, string> = {
  someday: "bg-muted text-muted-foreground",
  planned: "bg-data-1/15 text-data-1",
  tried: "bg-data-2/15 text-data-2",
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
