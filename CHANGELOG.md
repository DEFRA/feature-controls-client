# @defra/feature-controls-client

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
