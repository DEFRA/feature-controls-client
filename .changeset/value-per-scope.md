---
"@defra/feature-controls-client": minor
---

Add value-per-scope support. A new optional `scope` constructor option sets the
consumer's identity; `getFeature` resolves a feature's value for that scope
(falling back to the control's `default` scope), and the same resolution is
applied to convict config bindings and `onChange` hooks. The client now requests
`Accept-Version: 2` from the broker and reads the full scope-map from the
`valuesByScope` message attribute on pushed updates. Backward compatible: with no
`scope` configured, and against an older broker returning a single value,
everything resolves to the `default` scope as before.
