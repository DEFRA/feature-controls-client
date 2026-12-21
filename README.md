# feature-controls-client

NPM module for allowing easy use of the grants feature controls system

## Usage

### Installation

```
npm install --save @defra/feature-controls-client
```

You will need to inform the Platform Experience team of the name of your service
that intends to consume feature controls, so your
service is added to the allowlist for the broker endpoints.

### Reading a feature

```js
import { FeatureControls } from "@defra/feature-controls-client";

const featureControls = new FeatureControls();

const { value } = await featureControls.getFeature("my_feature", {
  defaultValue: false,
});
```

Lookups fail soft: on a missing feature, a request failure, or a failure to
mint an auth token, the supplied `defaultValue` is returned rather than
throwing. A missing defaultValue will become `undefined`, but you should
provide one based on the data type you expect.

You can pass a `scope` in the options to `getFeature`. It both filters (the
`defaultValue` is returned when the flag does not have that scope) and selects
the value for that scope — see [Value per scope](#value-per-scope) below.

The constructor supports options to customise working with feature controls on
local environments etc, . however you should not need to modify anything for
basic integration with feature controls.

There is caching of the calls, default to 30 seconds, to avoid unnecessary calls.

### Value per scope

A feature control can carry a different value per scope. The client resolves the
value for the consumer's own scope, falling back to the control's `default`
scope when there is no entry for it. Set the consumer's identity once with the
`scope` constructor option:

```js
const featureControls = new FeatureControls({
  scope: "service.grants-ui", // this consumer's identity
});

// Resolves the `service.grants-ui` entry, or the control's `default` scope.
const { value } = await featureControls.getFeature("my_feature", {
  defaultValue: false,
});

// Read as a different scope for a single call.
const other = await featureControls.getFeature("my_feature", {
  scope: "grant.example-grants",
  defaultValue: false,
});
```

The `scope` passed to `getFeature` defaults to the constructor's `scope`. It is
used two ways, as before and as new:

- **Allow-list filter (unchanged):** if a scope is given and it is not one of
  the feature's `scopes`, the `defaultValue` is returned.
- **Value selection (new):** otherwise the feature's value for that scope is
  returned, or its `default` scope when the scope has no entry of its own.

With no `scope` configured anywhere, everything resolves to the `default`
scope — i.e. today's behaviour — so existing consumers need no change. An older
broker that returns a single (non-scoped) value is treated as that `default`.

The same resolution applies to values bound to convict config and to `onChange`
hooks (see below): they receive the value for the client's configured `scope`.

### Authentication

The broker requires a service-to-service bearer token in every deployed
environment. By default the client mints a CDP web identity token itself (via
STS) and attaches it as `Authorization: Bearer <token>` — consumers do not need
to wire anything up. Running locally (`ENVIRONMENT=local`) no token is minted
and no header is sent, matching the broker's local auth bypass.

To mint the token yourself, pass a `getToken` provider; the client still owns
the `Authorization` header. Return `null` to send no header.

```js
const featureControls = new FeatureControls({
  getToken: async () => myToken, // or null to omit the header
});
```

If your service is not yet in the allow list, it will return the default value,
alongside a 401 error.

### Listening for pushed updates

Besides the pull-based `getFeature`, the client can subscribe to feature-control
update events on an SQS queue and refresh its cached values as they change. Set
`FEATURES_QUEUE_URL` (the queue must use SNS raw message delivery), and the
client starts listening automatically on construction. The queue carries only
value updates and reactivations; expiries are corrected by the cache TTL.

```js
// Listens automatically when FEATURES_QUEUE_URL is set.
const featureControls = new FeatureControls();

// Opt out of auto-start and control the lifecycle yourself.
const manual = new FeatureControls({ useQueue: false });
manual.start();
await manual.stop(); // on shutdown
```

### Binding feature controls to a convict config

You can react to feature-control values with a `featureSetup` map of flag name
to its setup. Each setup can have a `configPath` (bind the flag to a
[convict](https://github.com/mozilla/node-convict) config entry) and/or an
`onChange` hook, filled independently:

```js
import { config } from "./config.js";

const featureControls = new FeatureControls({
  configObject: config,
  featureSetup: {
    MY_LOG_LEVEL_FLAG: { configPath: "log.level" },
    MY_PORT_FLAG: { configPath: "port" },
    MY_TOGGLE_FLAG: {
      onChange: (value) => reconfigureSomething(value),
    },
  },
});
```

Both are applied whenever the client learns a new value for the flag — when a
value is fetched via `getFeature` and when a pushed update arrives on the queue:

- `configPath` sets the convict entry (`config.set(path, value)`) and
  re-validates the config; a value that fails validation is discarded and the
  previous value is kept, so a bad flag can never leave the config invalid.
  Every `configPath` must exist in the config schema, otherwise the constructor
  throws, and binding a `configPath` requires a `configObject`.
- `onChange` is called with the new value. Its failures are swallowed so a
  broken hook can never break a lookup or the listener loop.

Notes:

- Updates only reach code that reads `config.get(path)` fresh each time;
  anything that read the value once at startup will not see later changes.
- If a path is also driven by an environment variable, the env var is used at
  startup and the flag will change it after.
- A `getFeature` call for an absent flag resolves to its `defaultValue`, and
  that default is written to the config entry, so pass the current config value
  (`config.get(path)`) as the default when you want an absent flag to leave the
  entry unchanged.

### Warming up at startup

By default the client fetches lazily: the first `getFeature` for a flag hits
the broker. To have the flags named in `featureSetup` fetched and applied up
front — so the cache (and any bound config entries) are current before the
first read — warm the client up:

```js
const featureControls = new FeatureControls({
  configObject: config,
  featureSetup,
});

featureControls.warmup(); // fetches every featureSetup flag in parallel
await featureControls.ready(); // resolves once that warm-up has finished
```

`warmup()` starts the work and returns nothing; `ready()` resolves when the
most recent warm-up completes (and immediately when `warmup()` has not been
called), so a health check or request handler can await readiness without
holding the warm-up itself. `warmup()` is safe to call again to re-warm.

For the common case, `FeatureControls.create` does all three steps and resolves
to the ready client:

```js
const featureControls = await FeatureControls.create({
  configObject: config,
  featureSetup,
});
```

During warm-up each flag is fetched with a default of its current config value
when it is mapped (so an absent flag leaves the config entry unchanged), and
`undefined` when it is not.

## Making changes

Refer to the [contributing documentation](CONTRIBUTING.md).

## Environment Variables

| Variable                              | Default                | Description                                                                       |
| ------------------------------------- | ---------------------- | --------------------------------------------------------------------------------- |
| `ENVIRONMENT`                         | `local`                | CDP environment. `local` targets `http://localhost:3001` and sends no auth token. |
| `FEATURE_CONTROL_AUTH_AUDIENCE`       | `grants-config-broker` | JWT audience requested when minting the broker service token.                     |
| `FEATURE_CONTROL_AUTH_TOKEN_DURATION` | `60`                   | Minted token lifetime in seconds (max 900).                                       |
| `FEATURES_QUEUE_URL`                  | `#`                    | SQS queue URL for pushed feature-control updates. `#` (the default) disables it.  |
| `AWS_REGION`                          | `eu-west-2`            | AWS region for the SQS listener.                                                  |
| `AWS_ENDPOINT_URL`                    | _(unset)_              | AWS endpoint override, used to point the SQS listener at LocalStack.              |

## License

THIS INFORMATION IS LICENSED UNDER THE CONDITIONS OF THE OPEN GOVERNMENT LICENCE found at:

<http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3>

The following attribution statement MUST be cited in your products and applications when using this information.

> Contains public sector information licensed under the Open Government license v3

### About the licence

The Open Government Licence (OGL) was developed by the Controller of Her Majesty's Stationery Office (HMSO) to enable information providers in the public sector to license the use and re-use of their information under a common open licence.

It is designed to encourage use and re-use of information freely and flexibly, with only a few conditions.
