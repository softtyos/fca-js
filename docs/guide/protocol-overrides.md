# Protocol Registry & Runtime Overrides

Meta periodically rotates GraphQL `doc_id` values and Lightspeed `version_id` constants. Instead of hardcoding magic numbers across API modules, `@softtynet/fca-js` centralizes every protocol constant in `ProtocolRegistry` (`src/protocol/docIds.ts`).

## Overriding `doc_id` at Runtime

You can override any `doc_id` or Lightspeed constant per `FcaClient` instance without modifying or rebuilding the SDK:

```ts
import { FcaClient } from "@softtynet/fca-js";

const client = new FcaClient({
  protocolOverrides: {
    docIds: {
      GET_THREAD_LIST: "3426149104143726",
      GET_THREAD_INFO: "3449967031715030",
      SET_MESSAGE_REACTION: "1491398900900362",
    },
    lightspeed: {
      versionId: "9523201934447612",
      taskLabels: {
        SEND_MESSAGE: "46",
      },
    },
  },
});
```

## Inspecting Defaults

```ts
import { DEFAULT_DOC_IDS, LIGHTSPEED_CONSTANTS } from "@softtynet/fca-js";

console.log(DEFAULT_DOC_IDS.GET_THREAD_LIST);
console.log(LIGHTSPEED_CONSTANTS.VERSION_ID);
```
