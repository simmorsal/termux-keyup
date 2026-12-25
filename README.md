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
`~/.opencode/plugin/` and restart OpenCode.

Each harness loads only its own part: pi discovers `extensions/index.ts` by
convention and ignores the OpenCode export; OpenCode loads the `./tui` part and
ignores the pi extension.

## Usage

- **pi:** click the input area (between the ── borders). Cursor placed,
  keyboard appears on that same tap. Clicks under ~600ms apart land in Termux
  while tracking is off. `/keyboard` arms the window manually. Debug log:
  `~/.pi/termux-keyboard.log`.
- **OpenCode:** click the one-line strip above the composer, or press
  `ctrl+space`, then tap. The plugin flips `renderer.useMouse` off ~600ms so
  Termux's native tap-to-keyboard path fires, then back on. OpenCode plugins
  can't hook the composer's own mouse handlers, hence the strip.

## How it works

Termux runs `InputMethodManager.showSoftInput` on its terminal view via a
focus listener ~500ms after a tap, but only treats the terminal as
tap-addressable when mouse capture is off. Both parts toggle capture off on
trigger (pi via raw escape sequences `\x1b[?1000l...` to the tty, OpenCode via
its live `renderer.useMouse` property), let Termux's own path show the keyboard,
and toggle back on. pi also runs a heartbeat that re-asserts tracking if a
toggle ever lands out of order.
