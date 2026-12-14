---
"@defra/feature-controls-client": minor
---

Now we can setup a queue that receives messages from the feature controls
topic to handle push notifications of changes in value. This will refresh
the TTL in the cache for the value changed. If the link to the queue is not
present, the push system will not be used.
