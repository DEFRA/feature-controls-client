# feature-controls-client

NPM module for allowing easy use of the grants feature controls system

## Usage

### Installation

```
npm install --save @defra/feature-controls-client
```

You will need to inform the Platform Experience team of the name of your service that intends to consume feature controls, so your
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

You can pass a scope in the options to getFeature. In which case the results will be filtered, based on the flag having that scope or not. If the
scope is not present, then the default value will be returned.

The constructor supports options to customise working with feature controls on local environments etc, . however you should not need to modify anything for basic integration with feature controls.

There is caching of the calls, default to 30 seconds, to avoid unnecessary calls.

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

## Making changes

Refer to the [contributing documentation](CONTRIBUTING.md).

## Environment Variables

| Variable                              | Default                | Description                                                                       |
| ------------------------------------- | ---------------------- | --------------------------------------------------------------------------------- |
| `ENVIRONMENT`                         | `local`                | CDP environment. `local` targets `http://localhost:3001` and sends no auth token. |
| `BACKEND_SERVICE_AUTH_AUDIENCE`       | `grants-config-broker` | JWT audience requested when minting the broker service token.                     |
| `BACKEND_SERVICE_AUTH_TOKEN_DURATION` | `60`                   | Minted token lifetime in seconds (max 900).                                       |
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
