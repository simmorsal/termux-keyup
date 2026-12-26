import { Plugin } from "@opencode/plugin/tui"

/**
 * termux-keyup for OpenCode.
 *
 * OpenCode's TUI captures the mouse by default (`mouse: true`), and Termux
 * only shows its soft keyboard on tap when mouse capture is OFF. Same problem
 * as pi's fullscreen mode.
 *
 * Unlike pi, OpenCode's TUI exposes the mouse state live: flipping
 * `renderer.useMouse` off makes Termux's native tap-to-keyboard path fire on
 * the next tap; flipping it back on ~600ms later restores click-to-select and
 * friends. A one-line invisible strip above the composer is the click target,
 * plus a ctrl+space global keybind for anywhere.
 */

const WINDOW_MS = 600

export default Plugin.define({
  id: "termux.keyup",
  setup(context) {
    let timer: ReturnType<typeof setTimeout> | undefined

    const arm = (): void => {
      context.ui.toast.show({ message: "termux-keyup: keyboard armed" })
      context.renderer.useMouse = false
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        context.renderer.useMouse = true
        timer = undefined
      }, WINDOW_MS)
    }

    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "termux-keyup.arm",
          title: "Show Termux keyboard",
          bind: "ctrl+space",
          palette: true,
          slash: { name: "keyup" },
          run: () => arm(),
        },
      ],
    }))

    // Home screen has no session composer; its footer is the tap target there.
    context.ui.slot({
      append: "home.footer",
      render: () => (
        <box height={1} onMouseDown={() => arm()}>
          <text>tap for keyboard</text>
        </box>
      ),
    })

    return context.ui.slot({
      append: "session.composer.top",
      render: () => (
        <box height={1} onMouseDown={() => arm()}>
          <text>tap for keyboard</text>
        </box>
      ),
    })
  },
})
