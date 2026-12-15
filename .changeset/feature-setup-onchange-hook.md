---
"@defra/feature-controls-client": minor
---

Add an `onChange` hook to `featureSetup`. Alongside `configPath`, each flag's
setup can carry an `onChange` function, filled independently of the config
binding, that is called with the new value whenever the client fetches or is
pushed a value for the flag. Its failures are swallowed so a broken hook cannot
break a lookup or the listener loop.
