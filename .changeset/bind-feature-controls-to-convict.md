---
"@defra/feature-controls-client": minor
---

Add `configObject` and `featureSetup` options so feature controls can drive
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
