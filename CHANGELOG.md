# Changelog

## [1.0.0] - 2026-12-25

- Initial release, one package for both agents.
- pi (`extensions/`): click the editor area to show the Termux soft keyboard;
  cursor placement unaffected; tracking auto-restores ~600ms later; working
  status embedded in the editor border.
- OpenCode (`./tui`): click the strip above the composer or press ctrl+space;
  `renderer.useMouse` flipped off ~600ms for Termux's native tap path, then on.
