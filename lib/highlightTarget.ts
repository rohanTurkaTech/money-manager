export const HIGHLIGHT_STORAGE_KEY = "mm_highlight_target";
export const HIGHLIGHT_EVENT = "mm:shortcut-highlighted";

export interface HighlightOptions {
  label?: string;
  shortcutHint?: string;
  durationMs?: number;
  focus?: boolean;
}

export interface HighlightEventDetail {
  targetId: string;
  label?: string;
  shortcutHint?: string;
  durationMs: number;
}

interface PendingHighlight extends HighlightOptions {
  targetId: string;
  ts: number;
}

let activeTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let activeElement: HTMLElement | null = null;

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
    return false;
  }
  return el.getClientRects().length > 0;
}

function findTargetElement(targetId: string): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const selector = `[data-shortcut-target="${CSS.escape(targetId)}"]`;
  const matches = Array.from(document.querySelectorAll<HTMLElement>(selector));
  return matches.find(isElementVisible) || null;
}

function clearActiveHighlight() {
  if (activeTimer) {
    clearTimeout(activeTimer);
    activeTimer = null;
  }
  if (activeElement) {
    activeElement.classList.remove("mm-shortcut-highlight");
    activeElement = null;
  }
}

export function highlightShortcutTarget(
  targetId: string,
  options: HighlightOptions = {},
  attempt = 0
): void {
  if (typeof window === "undefined" || !targetId) return;
  if (attempt === 0 && retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  const el = findTargetElement(targetId);
  if (!el) {
    // Wait briefly for route transitions or client components to finish mounting
    if (attempt < 20) {
      retryTimer = setTimeout(() => {
        highlightShortcutTarget(targetId, options, attempt + 1);
      }, 150);
    }
    return;
  }

  const durationMs = options.durationMs ?? 2800;
  clearActiveHighlight();

  // Force reflow so repeating the same target restarts the pulse animation
  el.classList.remove("mm-shortcut-highlight");
  void el.offsetWidth;
  el.classList.add("mm-shortcut-highlight");
  activeElement = el;

  el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  const activeTag = document.activeElement?.tagName.toUpperCase();
  const isUserInField =
    activeTag === "INPUT" ||
    activeTag === "TEXTAREA" ||
    activeTag === "SELECT" ||
    (document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable);
  if (options.focus !== false && !isUserInField) {
    try {
      el.focus({ preventScroll: true });
    } catch {}
  }

  window.dispatchEvent(
    new CustomEvent<HighlightEventDetail>(HIGHLIGHT_EVENT, {
      detail: {
        targetId,
        label: options.label,
        shortcutHint: options.shortcutHint,
        durationMs,
      },
    })
  );

  activeTimer = setTimeout(() => {
    clearActiveHighlight();
  }, durationMs);
}

export function scheduleHighlightTarget(targetId: string, options: HighlightOptions = {}): void {
  if (typeof window === "undefined" || !targetId) return;
  try {
    const payload: PendingHighlight = {
      targetId,
      label: options.label,
      shortcutHint: options.shortcutHint,
      durationMs: options.durationMs,
      focus: options.focus,
      ts: Date.now(),
    };
    sessionStorage.setItem(HIGHLIGHT_STORAGE_KEY, JSON.stringify(payload));
  } catch {}
}

export function consumePendingHighlight(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = sessionStorage.getItem(HIGHLIGHT_STORAGE_KEY);
    if (!raw) return;
    sessionStorage.removeItem(HIGHLIGHT_STORAGE_KEY);
    const parsed = JSON.parse(raw) as Partial<PendingHighlight>;
    if (!parsed?.targetId) return;
    // Ignore stale entries older than 10 seconds
    if (typeof parsed.ts === "number" && Date.now() - parsed.ts > 10_000) return;
    highlightShortcutTarget(parsed.targetId, {
      label: parsed.label,
      shortcutHint: parsed.shortcutHint,
      durationMs: parsed.durationMs,
      focus: parsed.focus,
    });
  } catch {}
}
