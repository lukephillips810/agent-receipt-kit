# Agent Receipt Kit

A small TypeScript framework for recording what an agent host observed without saving tool arguments, result bodies or transcripts. Receipts bind events to a session, task revision, repository revision and executable digest.

```text
host adapter → closed metadata parser → scope / age checks → bounded ledger
```

## Run

Node 24+, no dependencies or build step:

```sh
npm test
```

Import `agentScopeHash`, `parseAgentReceipt` and `ReceiptLedger` from `receipts.ts`. [test.mjs](test.mjs) provides complete synthetic receipts and executable usage examples.

```ts
const ledger = new ReceiptLedger(scope, 1000, 86_400_000);
const result = ledger.append(receipt); // recorded | duplicate | capacity
const observations = ledger.snapshot();
```

## Code map

| Component | Classification | Significance |
| --- | --- | --- |
| `AgentScope` / `agentScopeHash` | Identity | Binds metadata to five explicit scope fields in a fixed hash order. |
| `parseAgentReceipt` | Input validation | Rejects unknown fields, invalid status/kind combinations and malformed timestamps. |
| `ReceiptLedger` | Bounded storage | TTL, capacity, duplicate detection, conflicting-ID rejection and defensive copies. |
| `test.mjs` | Failure cases | Covers stale/future events, changed scope, mutation and transcript-field rejection. |

## Observation is not authority

A completed tool receipt records an observation. It does not prove the result is correct, authorize another action or authenticate its producer. Hashes provide deterministic identities, not signatures. Adapter labels are caller-supplied; a production application must authenticate producers separately.

The ledger is intentionally in-memory and single-process. Restarting loses its contents. It is not an atomic distributed budget or durable audit service. Identifier validation limits shape, not sensitivity: never put a credential or personal identifier into an allowed field. Expiration uses the caller's clock; use a consistent clock and explicit timestamps for replay. Events remain in insertion order.

## Origin

Adapted from context-routing host receipt logic. Product-specific host names and disk persistence were removed; a bounded in-memory ledger and synthetic tests make the observation contract portable. No recorded sessions are included.

## Use as an agent skill

Clone this repository into a directory named after the repository, then place that directory in your agent's supported skills location. The root `SKILL.md` contains the entrypoint; keep its supporting files together. Alternatively, point an agent directly at `SKILL.md` for a single task. No global hooks or settings are installed automatically.

## License

MIT. See [LICENSE](LICENSE). All examples use synthetic data.
