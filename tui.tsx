import { Plugin } from "@opencode/plugin/tui"
import { appendFileSync, writeFileSync } from "node:fs"

/**
 * termux-keyup for OpenCode.
 *
 * OpenCode's TUI captures the mouse by default, and Termux only shows its
 * soft keyboard on tap when mouse capture is OFF. Flipping
 * `renderer.useMouse` off for ~600ms lets Termux's native tap-to-keyboard
 * path fire, then back on restores normal click handling.
 *
 * The composer node itself has no mouse listeners (clicks bubble to the root
 * node's down handler), so we wrap the nearest listener-owning ancestor and
 * only arm when the click lands in the composer's rect.
 */

const WINDOW_MS = 600
const LOG_FILE = "/data/data/com.termux/files/home/.opencode/termux-keyup.log"
const LOGGING = false

function log(msg: string): void {
  if (!LOGGING) return
  try {
    appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${msg}\n`)
  } catch {
    // logging must never break the TUI
  }
}

let arm: () => void = () => {}

export default Plugin.define({
  id: "termux.keyup",
  async setup(context) {
    if (LOGGING) { try { writeFileSync(LOG_FILE, `--- plugin load ${new Date().toISOString()} ---\n`) } catch {} }
    log("setup start")
    let timer: ReturnType<typeof setTimeout> | undefined

    arm = (): void => {
      log("ARM: useMouse off for " + WINDOW_MS + "ms")
      context.ui.toast.show({ message: "termux-keyup: keyboard armed" })
      context.renderer.useMouse = false
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        context.renderer.useMouse = true
        timer = undefined
        log("ARM window closed, useMouse back on")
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
      if (!composer) {
        log("scan: no focusable node found")
        return
      }

      // Nearest ancestor (or self) owning a mouse listener.
      let owner: any = composer
      while (owner) {
        if (typeof owner._mouseListener === "function" || owner._mouseListeners?.down) break
        owner = owner.parent
      }
      if (!owner) {
        log("scan: no listener-owning ancestor")
        return
      }

      if (active?.owner === owner) {
        // Same owner: just refresh the live composer reference.
        active.composerRef = composer
        return
      }

      // Owner changed (route switch, re-render): swap the wrap.
      unwrapActive()
      const origDown = owner._mouseListeners?.down
      const origSingle = owner._mouseListener
      const inComposer = (e: any): boolean => {
        const c = active?.composerRef
        if (!c) return false
        const top = (c._screenY ?? c.y ?? 0) - 2
        return (e.y ?? -1) >= top
      }
      const wrap = (fn: any): any => {
        if (typeof fn !== "function" || fn.__keyup) return fn
        const w = (e: any) => {
          if (e?.type === "down" && inComposer(e)) {
            log(`composer click at y=${e.y}`)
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
      log(
        `wrapped ${owner.constructor?.name} down; composer=${composer.constructor?.name} ` +
        `y=${composer._screenY ?? composer.y} self=${origSingle ? "yes" : "no"} map=${origDown ? "yes" : "no"}`
      )
    }, 300)

    try {
      context.keymap.layer(() => ({
        mode: "global",
        commands: [
          {
            id: "termux-keyup.arm",
            title: "Show Termux keyboard",
            bind: "ctrl+space",
            palette: true,
            slash: { name: "keyup" },
            run: () => {
              log("arm via keymap/palette/slash")
              arm()
            },
          },
        ],
      }))
      log("keymap layer registered")
    } catch (e) {
      log("keymap layer FAILED: " + (e as Error)?.message)
    }

    log("setup done")
  },
})