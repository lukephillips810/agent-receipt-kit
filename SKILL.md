---
name: agent-receipt-kit
description: Integrate bounded, metadata-only agent observations into a local application. Use for receipt parsing, revision binding and replay without retaining tool bodies.
license: MIT
---

Read [README.md](README.md) and the receipt types before integrating. Map host events to the closed event/status vocabulary; never stuff arguments, result text, personal identifiers or credentials into token fields. Keep scope and revision explicit.

Use `parseAgentReceipt` at the boundary and `ReceiptLedger` for bounded local observations. Handle duplicate, capacity, expired, conflicting-ID and invalid-scope outcomes explicitly. Use synthetic events for tests.

A receipt is evidence that an adapter reported an event, not proof of authority or domain correctness. Authenticate producers outside this library. Do not infer approval from completion or promote a synthetic adapter into a verified host. Read [test.mjs](test.mjs) for runnable edge cases.
