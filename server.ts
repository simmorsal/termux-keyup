import { Plugin } from "@opencode/plugin"

/**
 * Identity half of the plugin: OpenCode derives a plugin's id from the server
 * part's Plugin.define, so a TUI-only package needs this stub to be loaded at
 * all. The actual work lives in ./tui.
 */
export default Plugin.define({
  id: "termux.keyup",
  setup: () => {},
})
