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
 * friends.
 */

const WINDOW_MS = 600

let arm: () => void = () => {}

export default Plugin.define({
  id: "termux.keyup",
  async setup(context) {
    let timer: ReturnType<typeof setTimeout> | undefined

    arm = (): void => {
      context.ui.toast.show({ message: "termux-keyup: keyboard armed" })
      context.renderer.useMouse = false
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        context.renderer.useMouse = true
        timer = undefined
      }, WINDOW_MS)
    }

    const r = context.renderer as any
    const wrapFn = (fn: any): any => {
      if (typeof fn !== "function" || fn.__keyup) return fn
      const w = (e: any) => {
        // Defer: flipping useMouse mid-dispatch breaks OpenCode's own click
        // handling (focus, panels). Let the event finish with tracking on.
        if (e?.type === "down") setTimeout(arm, 0)
        return fn(e)
      }
      w.__keyup = true
      return w
    }
    const scan = setInterval(() => {
      const wrapNode = (n: any): void => {
        if (!n) return
        n._mouseListener = wrapFn(n._mouseListener)
        const ml = n._mouseListeners
        if (ml && typeof ml === "object") {
          for (const k of Object.keys(ml)) ml[k] = wrapFn(ml[k])
        }
      }
      // The composer textarea: the tallest focusable node with a down handler,
      // lowest on screen. Wrapping anything else makes every panel/sidebar
      // click arm the window and eats the next tap.
      let best: any = null
      let bestScore = -1
      const walk = (n: any, d: number): void => {
        if (!n || d > 12) return
        const hasDown =
          (n._mouseListeners && typeof n._mouseListeners.down === "function") ||
          typeof n._mouseListener === "function"
        if (n._focusable && hasDown) {
          const y = n._screenY ?? 0
          const h = typeof n._height === "number" ? n._height : 0
          const score = y * 1000 + h
          if (score > bestScore) {
            bestScore = score
            best = n
          }
        }
        for (const c of n._childrenInLayoutOrder ?? []) walk(c, d + 1)
      }
      walk(r.root, 0)
      wrapNode(best)
    }, 300)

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


  },
})
