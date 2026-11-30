import type { BusinessProfile, PageFacts } from "@/lib/scanner/types";

/**
 * Rule-based copywriting for titles, descriptions and alt text. Milestone 2
 * adds an optional AI writer behind the same functions; whatever writes the
 * text, the same validators below decide whether it can be used.
 */

export const TITLE_MAX = 60;
export const DESC_MIN = 120;
export const DESC_MAX = 155;

const GENERIC = /^(home|homepage|index|welcome|untitled|main|default)$/i;

export function topicFor(page: PageFacts): string | null {
  const h1 = page.h1s.find((h) => !GENERIC.test(h) && h.length <= 70);
  if (h1) return h1;
  const h2 = page.headings.find((h) => h.level === 2 && h.text.length <= 70)?.text;
  if (h2) return h2;
  const seg = page.path.split("?")[0]!.split("/").filter(Boolean).pop();
  if (seg) return titleCase(decodeURIComponent(seg).replace(/\.[a-z]+$/i, "").replace(/[-_]+/g, " "));
  return null;
}

export function writeTitle(page: PageFacts, profile: BusinessProfile): string {
  const brand = profile.name ?? "";
  const isHome = page.path === "/" || page.path === "";
  let topic = isHome
    ? (profile.category ? titleCase(profile.category) : topicFor(page))
    : topicFor(page);
  if (topic && brand && topic.toLowerCase().includes(brand.toLowerCase())) topic = null;
  const parts = isHome ? [brand, topic] : [topic, brand];
  const joined = parts.filter(Boolean).join(isHome ? " – " : " | ");
  return fitWords(joined || brand || "Home", TITLE_MAX);
}

export function writeDescription(page: PageFacts, profile: BusinessProfile): string {
  const brand = profile.name ?? "";
  const base = page.summary || page.og["og:description"] || "";
  if (base.length >= DESC_MIN - 30) {
    // Prefer whole sentences from the page itself.
    let out = "";
    for (const s of base.match(/[^.!?]+[.!?]+/g) ?? [base]) {
      if ((out + s).trim().length > DESC_MAX) break;
      out = (out + s).trim();
    }
    if (out.length < 70) out = fitWords(base, DESC_MAX);
    return out;
  }
  // Template fallback built only from known facts.
  const topic = topicFor(page);
  const pieces = [
    topic && brand ? `${topic} at ${brand}.` : brand ? `${brand}.` : topic ? `${topic}.` : "",
    profile.category ? `Your local ${profile.category}${profile.city ? ` in ${profile.city}` : ""}.` : "",
    base,
    profile.phone ? `Call ${profile.phone}.` : "",
  ].filter(Boolean);
  return fitWords(pieces.join(" "), DESC_MAX);
}

/**
 * Alt text from an image file name. Returns "" for images that look
 * decorative, and null when the name says nothing useful (the image is then
 * left for review instead of getting a meaningless description).
 */
export function writeAlt(src: string, width: number | null, height: number | null): string | null {
  if ((width !== null && width <= 32) || (height !== null && height <= 32)) return "";
  let name: string;
  try {
    name = decodeURIComponent(new URL(src).pathname.split("/").pop() ?? "");
  } catch {
    return null;
  }
  if (/(spacer|pixel|blank|divider|icon|sprite|bg|background)/i.test(name)) return "";
  const words = name
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[-_.]+/g, " ")
    .replace(/\b\d+x\d+\b/g, " ")
    .replace(/\b(img|image|dsc|pic|photo|screenshot|scaled|copy|final|min|large|small|thumb)\b/gi, " ")
    .replace(/\b[a-f0-9]{8,}\b/gi, " ")
    .replace(/\b\d+\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (words.length < 4 || words.split(" ").length < 1) return null;
  const sentence = words.toLowerCase();
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

export function fitWords(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const at = cut.lastIndexOf(" ");
  return (at > max * 0.6 ? cut.slice(0, at) : t.slice(0, max)).replace(/[\s,;:|–-]+$/, "");
}

export function titleCase(s: string): string {
  return s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

/** Makes each value unique across pages by adding the page topic when needed. */
export function dedupe(values: Map<string, string>, pages: PageFacts[], max: number): void {
  const counts = new Map<string, number>();
  for (const v of values.values()) counts.set(v.toLowerCase(), (counts.get(v.toLowerCase()) ?? 0) + 1);
  for (const [path, v] of values) {
    if ((counts.get(v.toLowerCase()) ?? 0) < 2) continue;
    const page = pages.find((p) => p.path === path);
    const seg = path.split("/").filter(Boolean).pop();
    const extra = page ? topicFor(page) : seg;
    if (extra && !v.toLowerCase().includes(extra.toLowerCase())) values.set(path, fitWords(`${extra} – ${v}`, max));
  }
}
