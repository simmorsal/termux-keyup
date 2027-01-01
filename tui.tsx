import { Plugin } from "@opencode/plugin/tui"
import { execFileSync } from "node:child_process"

/**
 * termux-keyup for OpenCode.
 *
 * OpenCode's TUI captures the mouse by default, and Termux only shows its
 * soft keyboard on tap when mouse capture is OFF. Flipping
 * `renderer.useMouse` off for ~250ms lets Termux's native tap-to-keyboard
 * path fire, then back on restores normal click handling.
 *
 * The composer node itself has no mouse listeners (clicks bubble to the root
 * node's down handler), so we wrap the nearest listener-owning ancestor and
 * only arm when the click lands in the composer's rect.
 */

/** Tracking must be off only until the tap's up arrives (Termux then commits
 * to showing the keyboard via its own ~500ms background timer, which does not
 * re-check tracking). A long window makes a second tap land as a native tap,
 * whose toggle cancels the pending show. */
const WINDOW_MS = 250

/** Inside tmux, tmux itself owns the outer terminal's mouse reporting and
 * ignores the pane app's tracking toggles, so the pane's `?1000l` never
 * reaches Termux. Also flip tmux's own mouse mode for the window's duration. */
const tmuxActive = process.env.TMUX !== undefined
let tmuxMousePrev: string | undefined
if (tmuxActive) {
  try {
    tmuxMousePrev = execFileSync("tmux", ["show-options", "-pv", "mouse"], { encoding: "utf8" }).trim() || "off"
  } catch {
    tmuxMousePrev = undefined
  }
}
const setTmuxMouse = (value: string): void => {
  if (!tmuxMousePrev) return
  try {
    execFileSync("tmux", ["set", "-p", "mouse", value])
  } catch {
    // tmux mouse handling must never break the TUI
  }
}

let arm: () => void = () => {}

export default Plugin.define({
  id: "termux.keyup",
  async setup(context) {
    let timer: ReturnType<typeof setTimeout> | undefined

    arm = (): void => {
      context.renderer.useMouse = false
      setTmuxMouse("off")
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        context.renderer.useMouse = true
        setTmuxMouse(tmuxMousePrev ?? "on")
        timer = undefined
      }, WINDOW_MS)
    }

    const r = context.renderer as any

    // Single active wrap. `composerRef` is read live at event time so the rect
    // never goes stale when route changes swap the composer node.
    let active: {
      owner: any
      origDown: any
      origSingle: any
      composerRef: any
    } | null = null

    const unwrapActive = (): void => {
      if (!active) return
      const { owner, origDown, origSingle } = active
      if (origDown) owner._mouseListeners.down = origDown
      if (origSingle) owner._mouseListener = origSingle
      delete owner.__keyupWrapped
      active = null
    }

    const scan = setInterval(() => {
      // Composer: bottom-most focusable node (the one-line prompt strip).
      let composer: any = null
      let composerY = -1
      const walk = (n: any, d: number): void => {
        if (!n || d > 15) return
        if (n._focusable) {
          const y = n._screenY ?? n.y ?? 0
          if (y > composerY) {
            composerY = y
            composer = n
          }
        }
        for (const c of n._childrenInLayoutOrder ?? []) walk(c, d + 1)
      }
      walk(r.root, 0)
      if (!composer) return

      // Region node: the composer's parent box when it is taller than the
      // textarea — the box includes the padding rows above/below the text,
      // and clicks there dispatch to the box, not the textarea.
      const regionOf = (n: any): { top: number; bottom: number } => {
        const top = n._screenY ?? n.y ?? 0
        const h = typeof n._height === "number" ? n._height : (n.height ?? 1)
        return { top, bottom: top + h }
      }
      const own = regionOf(composer)
      const parent = composer.parent
      const regionNode =
        parent && regionOf(parent).bottom - regionOf(parent).top > own.bottom - own.top ? parent : composer

      // Nearest ancestor (or self) of the region owning a mouse listener.
      let owner: any = regionNode
      while (owner) {
        if (typeof owner._mouseListener === "function" || owner._mouseListeners?.down) break
        owner = owner.parent
      }
      if (!owner) return

      if (active?.owner === owner) {
        // Same owner: just refresh the live composer reference.
        active.composerRef = composer
        return
      }

      // Owner changed (route switch, re-render): swap the wrap.
      unwrapActive()
      const origDown = owner._mouseListeners?.down
      const origSingle = owner._mouseListener
      const inRegion = (e: any): boolean => {
        const c = active?.composerRef
        if (!c) return false
        const own = regionOf(c)
        const p = c.parent
        const r =
          p && regionOf(p).bottom - regionOf(p).top > own.bottom - own.top
            ? regionOf(p)
            : { top: own.top - 2, bottom: own.bottom + 2 }
        const y = e.y ?? -1
        return y >= r.top && y <= r.bottom
      }
      const wrap = (fn: any): any => {
        if (typeof fn !== "function" || fn.__keyup) return fn
        const w = (e: any) => {
          if (e?.type === "down" && inRegion(e)) {
            setTimeout(arm, 0)
          }
          return fn(e)
        }
        w.__keyup = true
        return w
      }
      if (origDown) owner._mouseListeners.down = wrap(origDown)
      if (origSingle) owner._mouseListener = wrap(origSingle)
      owner.__keyupWrapped = true
      active = { owner, origDown, origSingle, composerRef: composer }
    }, 300)
  },
})