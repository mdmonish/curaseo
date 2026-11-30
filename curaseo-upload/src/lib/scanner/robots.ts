/** Minimal robots.txt reader: the rules for "*" plus Sitemap lines. */
export interface RobotsRules {
  disallow: string[];
  allow: string[];
  sitemaps: string[];
}

export function parseRobots(body: string): RobotsRules {
  const rules: RobotsRules = { disallow: [], allow: [], sitemaps: [] };
  let applies = false;
  let sawRuleSinceAgent = false;
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (key === "sitemap") {
      if (value) rules.sitemaps.push(value);
      continue;
    }
    if (key === "user-agent") {
      if (sawRuleSinceAgent) applies = false; // a new group starts
      sawRuleSinceAgent = false;
      if (value === "*") applies = true;
      continue;
    }
    sawRuleSinceAgent = true;
    if (!applies) continue;
    if (key === "disallow" && value) rules.disallow.push(value);
    if (key === "allow" && value) rules.allow.push(value);
  }
  return rules;
}

export function isAllowed(rules: RobotsRules, path: string): boolean {
  const match = (list: string[]) =>
    list.filter((p) => path.startsWith(p.replace(/\*.*$/, "").replace(/\$$/, ""))).reduce((a, p) => Math.max(a, p.length), -1);
  return match(rules.allow) >= match(rules.disallow);
}

export function disallowsEverything(rules: RobotsRules): boolean {
  return rules.disallow.includes("/") && !rules.allow.some((a) => a === "/" || a.length > 1);
}
