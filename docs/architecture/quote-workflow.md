# Quote workflow — revised state machine (D4, D5)

Status: model **APPROVED** (D4/D5); acceptance **evidence policy REQUIRES PO APPROVAL** before implementation (Q5). Built on the existing KimKim-ERP-API implementation (approval track + delivery track), not a rewrite.

## Two independent tracks
Approval (internal) and acceptance (customer) are separate events, each with actor, timestamp, status, evidence/reference and an audit record.

```mermaid
stateDiagram-v2
  direction LR
  state "Approval track (status)" as A {
    [*] --> draft
    draft --> pending_approval: submit [owner, lines valid]
    pending_approval --> approved: approve [approver ≠ requester, quotation:approve]
    pending_approval --> changes_requested: request_changes [reason]
    pending_approval --> rejected: reject [reason] (new)
    changes_requested --> pending_approval: submit [after edit]
    draft --> cancelled: cancel (new)
    changes_requested --> cancelled: cancel (new)
  }
  state "Delivery & acceptance track (deliveryStatus, only when approved)" as D {
    [*] --> not_sent
    not_sent --> sent: mark_sent [channel, reference]
    sent --> accepted: record_response(accepted) [evidence]
    sent --> declined: record_response(declined) [reason]
    not_sent --> expired: expire [validUntil passed] (job)
    sent --> expired: expire [validUntil passed] (job)
  }
```

Then: `accepted` + acceptance **verified** (+ contract recorded, if Q4 keeps that rule) → `create_order` → Sales Order (one per quote, idempotent).

Editing an approved quote is not allowed; a revision creates a new quote version (`revisionOf`) that goes back through approval.

## Acceptance evidence policy (proposal for PO approval)
| Evidence type | Example | Verification |
|---|---|---|
| `signed_document` | Signed PDF / e-contract uploaded | Recorded by Sales; **verified by a different user** with `quotation:verify-acceptance` (Sales Manager / Finance) |
| `customer_email` | Customer's email reply (file or message id) | Same as above |
| `customer_portal` | Customer clicks accept on a tokenised link (later phase) | System-verified (token, IP, timestamp) |
| `authorized_confirmation` | Phone/meeting confirmation by a named customer contact | Requires note + contact + second-user verification |

Rules:
1. `record_response(accepted)` without an evidence attachment/reference → **422 `EVIDENCE_REQUIRED`**.
2. A Sales click records acceptance as `verification: unverified`. It is **never** treated as independently verified.
3. `verify_acceptance` by a user ≠ recorder, with permission; stored as a separate event (actor, time, note).
4. `create_order` requires `verification = verified` (or `customer_portal`).
5. Every event is appended to quote history and `audit_events`; evidence files are immutable (Blob, private).

## Server-driven actions
`GET /quotations/{id}` returns one `allowedActions` array (merging KimKim's `allowedActions` and `postApprovalActions`), computed from state × permission × ownership × dates. The FE renders buttons only from it.

## Configurable approval (D5)
Tenant setting `quote_approval`: `{ required: true, approverRoleIds: [...], thresholdAmount?: minor units }`. Requester ≠ approver always; transition table enforced server-side; every transition audited.
