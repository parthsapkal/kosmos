export const KOSMOS_BOT_USER_AGENT =
  "KOSMOS-Metadata-Bot/1.0 (+https://kosmosgeo.vercel.app/methodology)";

const BOT_AGENT_NAMES = ["kosmos-metadata-bot", "kosmos"];

interface RobotsGroup {
  agents: string[];
  rules: Array<{ allow: boolean; pattern: string }>;
}

/**
 * Parses a robots.txt document into RFC 9309 agent groups.
 */
export function parseRobotsTxt(rawText: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let currentAgents: string[] = [];
  let currentRules: Array<{ allow: boolean; pattern: string }> = [];
  let seenRuleInGroup = false;

  const flushGroup = () => {
    if (currentAgents.length > 0) {
      groups.push({ agents: currentAgents, rules: currentRules });
    }
    currentAgents = [];
    currentRules = [];
    seenRuleInGroup = false;
  };

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;

    const field = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (field === "user-agent") {
      if (seenRuleInGroup) {
        flushGroup();
      }
      if (value) {
        currentAgents.push(value.toLowerCase());
      }
    } else if (field === "disallow" && currentAgents.length > 0) {
      seenRuleInGroup = true;
      if (value) {
        currentRules.push({ allow: false, pattern: value });
      }
    } else if (field === "allow" && currentAgents.length > 0) {
      seenRuleInGroup = true;
      if (value) {
        currentRules.push({ allow: true, pattern: value });
      }
    }
  }

  flushGroup();
  return groups;
}

function matchesRobotsPattern(pathWithQuery: string, pattern: string): number {
  const anchoredEnd = pattern.endsWith("$");
  const core = anchoredEnd ? pattern.slice(0, -1) : pattern;
  const escaped = core
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  const regex = new RegExp(`^${escaped}${anchoredEnd ? "$" : ""}`);
  if (!regex.test(pathWithQuery)) return -1;
  return pattern.length;
}

/**
 * Evaluates whether a path+query is permitted for KOSMOS-Metadata-Bot under
 * RFC 9309 longest-match precedence (bot-specific group overrides `*`).
 */
export function isPathAllowedByRobotsTxt(
  rawText: string,
  pathWithQuery: string
): boolean {
  const groups = parseRobotsTxt(rawText);
  if (groups.length === 0) return true;

  const specificGroups = groups.filter((g) =>
    g.agents.some((agent) => BOT_AGENT_NAMES.includes(agent))
  );
  const targetGroups =
    specificGroups.length > 0
      ? specificGroups
      : groups.filter((g) => g.agents.includes("*"));

  if (targetGroups.length === 0) return true;

  let bestLength = -1;
  let bestAllow = true;

  for (const group of targetGroups) {
    for (const rule of group.rules) {
      const matchLen = matchesRobotsPattern(pathWithQuery, rule.pattern);
      if (matchLen > bestLength || (matchLen === bestLength && rule.allow)) {
        bestLength = matchLen;
        bestAllow = rule.allow;
      }
    }
  }

  return bestAllow;
}

/**
 * Creates a per-run origin-cached robots.txt compliance checker.
 * Conservatively disallows if robots.txt returns 401/403/5xx or errors out.
 */
export function createRobotsChecker(timeoutMs = 3500) {
  const cache = new Map<string, Promise<string | null | "blocked">>();

  const loadRobotsForOrigin = (origin: string) => {
    const existing = cache.get(origin);
    if (existing) return existing;

    const pending = (async (): Promise<string | null | "blocked"> => {
      try {
        const res = await fetch(`${origin}/robots.txt`, {
          headers: {
            Accept: "text/plain",
            "User-Agent": KOSMOS_BOT_USER_AGENT,
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (res.status === 404 || res.status === 410) {
          return null;
        }
        if (!res.ok) {
          return "blocked";
        }
        const text = await res.text();
        return text.slice(0, 200_000);
      } catch {
        return "blocked";
      }
    })();

    cache.set(origin, pending);
    return pending;
  };

  return {
    async isUrlAllowed(rawUrl: string): Promise<boolean> {
      try {
        const parsed = new URL(rawUrl);
        const robots = await loadRobotsForOrigin(parsed.origin);
        if (robots === "blocked") return false;
        if (robots === null) return true;
        return isPathAllowedByRobotsTxt(
          robots,
          `${parsed.pathname}${parsed.search}`
        );
      } catch {
        return false;
      }
    },
  };
}
