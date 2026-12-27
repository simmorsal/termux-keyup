# termux-keyup

pi's fullscreen TUI and OpenCode's TUI both capture the mouse by default, and
Termux only shows its soft keyboard on tap when mouse capture is off — so on
Android the keyboard never appears when you tap the prompt. One package, both
agents.

## Install

**pi:**

```bash
pi install npm:termux-keyup
```

or add `"npm:termux-keyup"` to the `packages` array in your Pi settings.

**OpenCode:**

```bash
opencode plugin add termux-keyup
```

or add `"termux-keyup"` to the `plugins` array in `~/.config/opencode/opencode.jsonc`.
For a local checkout without npm, symlink or copy this directory into
`~/.opencode/plugins/` and restart OpenCode.

Each harness loads only its own part: pi discovers `extensions/index.ts` by
convention and ignores the OpenCode export; OpenCode loads the `./tui` part and
ignores the pi extension.

## Usage

- **pi:** click the input area (between the ── borders). Cursor placed,
  keyboard appears on that same tap. Clicks under ~300ms apart land in Termux
  while tracking is off. `/keyboard` arms the window manually.
- **OpenCode:** click the composer textarea — or the padding rows above/below
  it inside its box. Keyboard pops ~500ms after the tap. `ctrl+space`, the
  command palette, or `/keyup` arm it manually too (Termux's extra-keys row has
  a CTRL key if you have no hardware keyboard).

Both log to a file when enabled (`~/.pi/termux-keyboard.log` and
`~/.opencode/termux-keyup.log`); each part has a `LOGGING` flag, off by default.

## How it works

Termux runs `InputMethodManager.showSoftInput` via a focus listener ~500ms
after a tap, but only treats the terminal as tap-addressable when mouse capture
is off. Both parts toggle capture off on trigger so Termux's own path shows the
keyboard, and toggle back on shortly after:

- **pi** writes the raw escape sequences (`\x1b[?1000l…` to the disable side)
  straight to the tty, re-enables after ~300ms, and runs a heartbeat that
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