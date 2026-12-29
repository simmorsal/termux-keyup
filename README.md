# termux-keyup

This extension/plugin will detect clicks on the text area in pi and OpenCode, and opens the keyboard. 

## Install

**pi:**

```bash
pi install npm:termux-keyup
```

**OpenCode:**

```bash
opencode plugin add termux-keyup
opencode service restart
```

## How it works

Termux runs `InputMethodManager.showSoftInput` via a focus listener ~500ms
after a tap, but only treats the terminal as tap-addressable when mouse capture
is off. Both parts toggle capture off on trigger so Termux's own path shows the
keyboard, and toggle back on shortly after:

- **pi** writes the raw escape sequences (`\x1b[?1000l…` to the disable side)
  straight to the tty, re-enables after ~250ms, and runs a heartbeat that
  re-asserts tracking if a toggle ever lands out of order.
- **OpenCode** flips its live `renderer.useMouse` property off for ~250ms —
  long enough for the tap's up-event to arrive (Termux then commits to showing
  the keyboard via its own ~500ms background timer, which doesn't re-check
  tracking) and short enough that a quick second tap still arrives with
  tracking on instead of being swallowed by Termux's native tap path. A plugin
  can't hook the composer's own mouse handlers directly, so the plugin scans
  the render tree for the bottom-most focusable node (the prompt), widens the
  hit region to its parent box (so the padding rows count too), and wraps that
  region's nearest listener-owning ancestor's `down` handler.

The disable has to land *after* the tap's down-event but *before* its up: with
tracking on at down-time the app still receives the click, and Termux's
tap-vs-mouse decision happens at up-time.

Each harness loads only its own part. pi looks for `extensions/index.ts`, and OpenCode loads `./tui`.
