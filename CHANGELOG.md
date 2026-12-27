# Changelog

## [1.1.0] - 2026-12-27

- OpenCode: click the composer textarea or its padding box directly (no more
  strip above the composer); wraps the region's nearest listener-owning
  ancestor instead of requiring focusable+down on one node; swaps the wrap on
  route changes; arm window shortened to 250ms so rapid taps don't cancel
  Termux's pending keyboard show.
- Both parts: debug logging behind a `LOGGING` flag, off by default.

## [1.0.0] - 2026-12-25

- Initial release, one package for both agents.
- pi (`extensions/`): click the editor area to show the Termux soft keyboard;
  cursor placement unaffected; tracking auto-restores ~600ms later; working
  status embedded in the editor border.
- OpenCode (`./tui`): click the strip above the composer or press ctrl+space;
  `renderer.useMouse` flipped off ~600ms for Termux's native tap path, then on.
