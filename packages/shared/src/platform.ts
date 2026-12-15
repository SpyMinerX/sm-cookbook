import type { Platform } from "./schemas";

const HOSTS: Array<[RegExp, Exclude<Platform, "manual">]> = [
  [/(^|\.)instagram\.com$/i, "instagram"],
  [/(^|\.)instagr\.am$/i, "instagram"],
  [/(^|\.)tiktok\.com$/i, "tiktok"],
  [/(^|\.)facebook\.com$/i, "facebook"],
  [/(^|\.)fb\.watch$/i, "facebook"],
  [/(^|\.)fb\.com$/i, "facebook"],
];

/** Pull the first http(s) URL out of shared text (share sheets often add extra words). */
export function extractUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) return null;
  return match[0].replace(/[),.;!?]+$/, "");
}

/** Detect which supported social platform a URL belongs to, or null if unsupported. */
export function detectPlatform(url: string): Exclude<Platform, "manual"> | null {
  let host: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    host = parsed.hostname;
  } catch {
    return null;
  }
  for (const [re, platform] of HOSTS) if (re.test(host)) return platform;
  return null;
}
