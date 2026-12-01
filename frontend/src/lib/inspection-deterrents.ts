/**
 * Centralized browser-inspection deterrent utility.
 * Note: Browser-level developer tools and native accelerators cannot be
 * completely disabled by page JavaScript. This utility provides capture-phase
 * deterrents for detectable shortcuts, context menus, and media dragging
 * without breaking forms, navigation, galleries, or accessibility.
 */

let activeCleanup: (() => void) | null = null;

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function isMediaElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "IMG" || tag === "VIDEO" || tag === "CANVAS" || tag === "PICTURE") {
    return true;
  }
  return Boolean(target.closest("[data-protected-media]"));
}

function isInspectionShortcut(e: KeyboardEvent): boolean {
  const key = (e.key || "").toLowerCase();
  const code = e.code || "";

  // F12 (Windows/Linux/macOS)
  if (e.key === "F12" || code === "F12") {
    return true;
  }

  // Windows / Linux: Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C
  if (
    e.ctrlKey &&
    e.shiftKey &&
    !e.metaKey &&
    (key === "i" || code === "KeyI" || key === "j" || code === "KeyJ" || key === "c" || code === "KeyC")
  ) {
    return true;
  }

  // macOS: Cmd+Option+I, Cmd+Option+J, Cmd+Option+C, Cmd+Option+U
  // Note: On macOS, Option+letter produces special characters in e.key, so e.code is essential.
  if (
    e.metaKey &&
    e.altKey &&
    (code === "KeyI" ||
      key === "i" ||
      code === "KeyJ" ||
      key === "j" ||
      code === "KeyC" ||
      key === "c" ||
      code === "KeyU" ||
      key === "u")
  ) {
    return true;
  }

  // View Source: Ctrl+U
  if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && (key === "u" || code === "KeyU")) {
    return true;
  }

  // Save Page: Ctrl+S / Cmd+S
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (key === "s" || code === "KeyS")) {
    return true;
  }

  return false;
}

export function installInspectionDeterrents(): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  // Prevent duplicate listeners across React StrictMode / remounts
  if (activeCleanup) {
    return activeCleanup;
  }

  const handleKeyDown = (e: KeyboardEvent) => {
    if (!isInspectionShortcut(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  };

  const handleContextMenu = (e: MouseEvent) => {
    if (isEditableElement(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragStart = (e: DragEvent) => {
    if (!isMediaElement(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  };

  window.addEventListener("keydown", handleKeyDown, { capture: true });
  window.addEventListener("contextmenu", handleContextMenu, { capture: true });
  window.addEventListener("dragstart", handleDragStart, { capture: true });

  activeCleanup = () => {
    window.removeEventListener("keydown", handleKeyDown, { capture: true });
    window.removeEventListener("contextmenu", handleContextMenu, { capture: true });
    window.removeEventListener("dragstart", handleDragStart, { capture: true });
    activeCleanup = null;
  };

  return activeCleanup;
}
