/**
 * Identity half of the plugin: OpenCode derives a plugin's id from the server
 * part, so a TUI-only package needs this stub to be loaded at all. The actual
 * work lives in ./tui.
 *
 * Plain object, no imports: a bare local directory has no node_modules, and
 * the server-side runtime does not resolve @opencode/plugin peers (the TUI
 * runtime does). The loader only validates a default export with an id and a
 * setup/effect function.
 */
export default {
  id: "termux.keyup",
  setup: () => {},
}
