export type RuleSection = {
  id: string;
  file: string;
  title: string;
};

export type RuleSnapshot = {
  issueDate: string;
  source: string;
  sectionCount: number;
  sections: RuleSection[];
};

export function xmlToText(xml: string): string {
  return xml
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#167;/g, "section")
    .replace(/\s+/g, " ")
    .trim();
}

export function findSections(snapshot: RuleSnapshot, query: string): RuleSection[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return snapshot.sections.filter((section) => {
    const hay = `${section.id} ${section.title}`.toLowerCase();
    return hay.includes(q) || section.id.toLowerCase() === q.replace(/^4\./, "4.");
  });
}

type EmbeddedRules = {
  snapshot: RuleSnapshot;
  sections: Record<string, string>;
};

function embeddedRules(): EmbeddedRules | undefined {
  return (globalThis as { __RULES__?: EmbeddedRules }).__RULES__;
}

export async function loadSnapshot(base = "/rules"): Promise<RuleSnapshot> {
  const embedded = embeddedRules();
  if (embedded) return embedded.snapshot;
  const response = await fetch(`${base}/snapshot.json`);
  if (!response.ok) throw new Error("rating schedule snapshot is missing");
  return response.json() as Promise<RuleSnapshot>;
}

export async function loadSectionText(section: RuleSection, base = "/rules"): Promise<string> {
  const embedded = embeddedRules();
  if (embedded) {
    const xml = embedded.sections[section.file];
    if (!xml) throw new Error(`section ${section.id} is missing`);
    return xmlToText(xml);
  }
  const response = await fetch(`${base}/sections/${section.file}`);
  if (!response.ok) throw new Error(`section ${section.id} is missing`);
  return xmlToText(await response.text());
}

export async function searchSnapshot(
  snapshot: RuleSnapshot,
  query: string,
  base = "/rules",
): Promise<Array<RuleSection & { excerpt: string }>> {
  const q = query.trim();
  if (!q) return [];
  const direct = findSections(snapshot, q);
  const hits: Array<RuleSection & { excerpt: string }> = [];
  const seen = new Set<string>();

  for (const section of direct) {
    const text = await loadSectionText(section, base);
    hits.push({ ...section, excerpt: text });
    seen.add(section.id);
  }

  if (hits.length === 0 || /^\d{4}[a-z]?$/i.test(q)) {
    for (const section of snapshot.sections) {
      if (seen.has(section.id)) continue;
      const text = await loadSectionText(section, base);
      if (text.toLowerCase().includes(q.toLowerCase())) {
        const at = text.toLowerCase().indexOf(q.toLowerCase());
        const start = Math.max(0, at - 180);
        hits.push({ ...section, excerpt: text.slice(start, start + 1600) });
        seen.add(section.id);
      }
      if (hits.length >= 8) break;
    }
  }
  return hits;
}
