# @defra/feature-controls-client

## 1.4.0

### Minor Changes

- 734167a: Add value-per-scope support. A new optional `scope` constructor option sets the
  consumer's identity; `getFeature` resolves a feature's value for that scope
  (falling back to the control's `default` scope), and the same resolution is
  applied to convict config bindings and `onChange` hooks. The client now requests
  `Accept-Version: 2` from the broker and reads the full scope-map from the
  `valuesByScope` message attribute on pushed updates. Backward compatible: with no
  `scope` configured, and against an older broker returning a single value,
  everything resolves to the `default` scope as before.

## 1.3.0

### Minor Changes

- f35875b: Add an `onChange` hook to `featureSetup`. Alongside `configPath`, each flag's
  setup can carry an `onChange` function, filled independently of the config
  binding, that is called with the new value whenever the client fetches or is
  pushed a value for the flag. Its failures are swallowed so a broken hook cannot
  break a lookup or the listener loop.

## 1.2.0

### Minor Changes

- 5ac8933: Add `configObject` and `featureSetup` options so feature controls can drive
  convict config entries. `featureSetup` maps each flag to its setup
  (`{ configPath }`); a mapped entry is updated (set and re-validated, with a
  revert on validation failure) whenever the client fetches or is pushed a new
  value for its flag.

  Also add eager warm-up for the flags named in `featureSetup`. Call `warmup()`
  to fetch and apply every mapped flag in parallel, then `await ready()` to wait
  for it to finish, or use the one-step `await FeatureControls.create(options)`
  which constructs, warms up, and resolves to the ready client. A mapped flag
  that is absent falls back to its current config value, leaving the entry
  unchanged; an unmapped flag falls back to `undefined`.

## 1.1.0

### Minor Changes

- f2ff130: Now we can setup a queue that receives messages from the feature controls
  topic to handle push notifications of changes in value. This will refresh
  the TTL in the cache for the value changed. If the link to the queue is not
  present, the push system will not be used.

## 1.0.0

### Major Changes

- 8beabee: Feature Controls Client is a library that allows different services to access the Feature Control System in a simplified way. Version 1.0.0 provides a pull system (http endpoint on the broker) to look at features, returning their value and scope(s). It does caching to avoid unnecessary calls, which by default is 30 seconds.

## 0.1.0

### Minor Changes

- 50d829e: Initial version for testing. We can retrieve features with a pull system

## 0.0.3

### Patch Changes

- 7f78281: Fixing publishing

## 0.0.2

### Patch Changes

- 6e10ee7: Bump version to trigger publish
