/**
 * A Fix is an instruction for the edge layer (milestone 3), stored as data.
 * Every operation is additive or a narrow replacement, never a free-form
 * rewrite of the owner's HTML.
 */
interface Base {
  id: string;
  issueId: string;
  path: string; // page path, or "*" for every page
  summary: string; // one line for the owner
  preview: string; // exact code shown in the report
}

export type Fix =
  | (Base & { kind: "set-title"; value: string })
  | (Base & { kind: "head-tag"; html: string; skipIfExists: string }) // CSS selector; skip when the page already has one
  | (Base & { kind: "set-attribute"; selector: string; attribute: string; value: string; onlyIfMissing: boolean })
  | (Base & { kind: "retag"; selector: string; from: string; to: string; requireVisualMatch: true })
  | (Base & { kind: "remove-element"; selector: string })
  | (Base & { kind: "response-header"; name: string; value: string | null }) // null = remove
  | (Base & { kind: "serve-file"; contentType: string; body: string })
  | (Base & { kind: "redirect"; match: "http" | "host" | "chain"; to: string; status: 301 | 308 })
  | (Base & { kind: "block-path"; patterns: string[] })
  | (Base & { kind: "cookie-flags"; flags: string[] })
  | (Base & { kind: "edge-cache"; ttlSeconds: number })
  | (Base & { kind: "optimize-images"; formats: string[] });
