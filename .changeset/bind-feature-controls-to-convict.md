---
"@defra/feature-controls-client": minor
---

Add `configObject` and `featureSetup` options so feature controls can drive
convict config entries. `featureSetup` maps each flag to its setup
(`{ configPath }`); a mapped entry is updated (set and re-validated, with a
revert on validation failure) whenever the client fetches or is pushed a new
value for its flag.
