/**
 * termux-keyboard (v8 — final)
 *
 * Problem: pi's fullscreen TUI enables terminal mouse tracking (?1000h etc.),
 * and Termux only runs its native tap->keyboard path (onSingleTapUp ->
 * KeyboardUtils.showSoftInput -> InputMethodManager.showSoftInput) when mouse
 * tracking is OFF. With tracking on, taps are consumed as mouse events.
 *
 * Fix: clicking the prompt editor area (between/including the two ── border
 * lines) writes the mouse-tracking DISABLE sequence straight to the terminal.
 * Termux's emulator state flips off, so your very next tap hits Termux's
 * native shell-tap path and the soft keyboard appears — exactly like tapping
 * a plain Termux shell. ARM_WINDOW_MS later the enable sequence is written
 * back, so click-to-expand and transcript selection keep working.
 *
 * The disable sequence lands at Termux within a few ms of the tap (that is
 * what opens the keyboard on that same tap), so the tracking-off window only
 * needs to outlive that: ARM_WINDOW_MS. Rapid clicks (>window apart) all
 * reach pi and move the cursor. A heartbeat re-asserts tracking every
 * HEARTBEAT_MS in case pi was busy and the disable arrived after the
 * re-enable, which would otherwise leave tracking stuck off.
 *
 * No activity restarts, no clear-task, no Settings screen, no dialog.
 */

import { CustomEditor, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { Component, TuiMouseEvent, TuiMouseEventResult } from "@earendil-works/pi-tui";
import { appendFileSync, writeFileSync } from "node:fs";

const LOG_FILE = "/data/data/com.termux/files/home/.pi/termux-keyboard.log";
/** Mirror of pi-tui's ENABLE_BUTTON_MOTION_MOUSE, inverted. */
const DISABLE_MOUSE = "\x1b[?1000l\x1b[?1002l\x1b[?1004l\x1b[?1006l";
const ENABLE_MOUSE = "\x1b[?1000h\x1b[?1002h\x1b[?1004h\x1b[?1006h";
/** How long tracking stays off after a click. Only needs to outlive the tap's
 * up-event (Termux commits to showing the keyboard then, via its own ~500ms
 * background timer); a longer window makes a rapid second tap land as a native
 * tap, whose toggle cancels the pending show. */
const ARM_WINDOW_MS = 250;
/** Re-assert tracking on this cadence to recover from a late disable; stays
 * quiet while an arm window is active so it can't flip tracking on early. */
const HEARTBEAT_MS = 600;

const LOGGING = false;
function log(msg: string): void {
  if (!LOGGING) return;
  try {
    appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${msg}\n`);
  } catch {
    // logging must never break the TUI
  }
}

function isTermux(): boolean {
  return process.env.TERMUX_VERSION !== undefined;
}

/** Over SSH this process isn't Termux, but the local terminal usually is —
 * the tracking toggle still reaches it, so arming stays meaningful. */
function isTermuxOrSsh(): boolean {
  return isTermux() || process.env.SSH_CONNECTION !== undefined;
}

export default function (pi: ExtensionAPI) {
  if (LOGGING) { try { writeFileSync(LOG_FILE, `--- extension load ${new Date().toISOString()} ---\n`); } catch {} }
  log(`extension loaded (TERMUX_VERSION=${process.env.TERMUX_VERSION ?? "unset"})`);

  let armTimer: NodeJS.Timeout | undefined;
  let heartbeat: NodeJS.Timeout | undefined;
  let fullscreenMode = false;

  /** Drop mouse tracking so the next tap hits Termux's native keyboard path. */
  const arm = (): void => {
    if (!isTermuxOrSsh()) return;
    process.stdout.write(DISABLE_MOUSE);
    log("arm: mouse tracking disabled");
    if (armTimer) clearTimeout(armTimer);
    armTimer = setTimeout(() => {
      armTimer = undefined;
      if (fullscreenMode) {
        process.stdout.write(ENABLE_MOUSE);
        log("arm: mouse tracking re-enabled");
      }
    }, ARM_WINDOW_MS);
  };

  /** Editor that arms the keyboard window when its area is clicked. */
  class TermuxKeyboardEditor extends CustomEditor {
    constructor(tui: any, theme: any, keybindings: any) {
      // Embed the working status in the editor's top border instead of the
      // standalone row above it.
      super(tui, theme, keybindings, { embedWorkingStatus: true });
      log("editor: TermuxKeyboardEditor created (default editor wrapped)");
    }

    handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
      log(`mouse: ${event.type} button=${event.button} x=${event.x} y=${event.y}`);
      const result = super.handleMouse(event);
      if (event.button === "left" && event.type === "click") arm();
      return result;
    }
  }

  /**
   * Wrap an already-configured editor component (from another extension) in a
   * transparent proxy that only adds the click-to-arm behavior.
   */
  function withKeyboardTrigger(inner: Component): Component {
    log("editor: proxying existing editor component");
    return new Proxy(inner, {
      get(target, prop, receiver) {
        if (prop === "handleMouse") {
          return (event: TuiMouseEvent) => {
            log(`mouse(proxy): ${event.type} button=${event.button} x=${event.x} y=${event.y}`);
            const result = (target as any).handleMouse?.(event);
            if (event.button === "left" && event.type === "click") arm();
            return result;
          };
        }
        const value = Reflect.get(target, prop, receiver);
        return typeof value === "function" ? value.bind(target) : value;
      },
      set(target, prop, value) {
        (target as any)[prop] = value;
        return true;
      },
      has(target, prop) {
        return prop in target;
      },
    }) as Component;
  }

  pi.on("session_start", async (_event, ctx) => {
    try {
      const { SettingsManager } = await import("@earendil-works/pi-coding-agent");
      fullscreenMode = SettingsManager.create(ctx.cwd).getTuiMode() === "fullscreen";
    } catch {
      fullscreenMode = true;
    }
    log(`session_start: pid=${process.pid} mode=${ctx.mode} fullscreen=${fullscreenMode} isTermux=${isTermux()}`);
    if (ctx.mode !== "tui") return;

    const previous = ctx.ui.getEditorComponent();
    log(`session_start: previous editor factory=${previous ? "yes" : "no (default)"}`);
    ctx.ui.setEditorComponent((tui: any, theme: any, keybindings: any) =>
      previous ? withKeyboardTrigger(previous(tui, theme, keybindings)) : new TermuxKeyboardEditor(tui, theme, keybindings)
    );

    ctx.ui.notify("termux-keyboard: click the input area for the soft keyboard", "info");

    // Recovery heartbeat: if a disable ever lands after its re-enable (pi was
    // busy), tracking would stay off and clicks would stop reaching pi.
    // Re-asserting every HEARTBEAT_MS caps that — but only outside an active
    // arm window, where flipping tracking on early would block Termux's
    // ~500ms focus-driven keyboard show.
    heartbeat = setInterval(() => {
      if (fullscreenMode && !armTimer) process.stdout.write(ENABLE_MOUSE);
    }, HEARTBEAT_MS);
  });

  pi.on("session_shutdown", () => {
    if (heartbeat) {
      clearInterval(heartbeat);
      heartbeat = undefined;
    }
    if (armTimer) {
      clearTimeout(armTimer);
      armTimer = undefined;
    }
  });

}
