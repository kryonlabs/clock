# Changelog

## Unreleased

- Package one portable Clock image on Linux, Android and web, with the Android
  alarm scheduler selected by its native provider.

- Read local Clock data before rendering the initial view so the controls are
  ready without waiting for the first animation frame.

- Refresh the view when a local write completes between clock ticks, so a
  saved tab change does not leave the stopwatch controls busy.
