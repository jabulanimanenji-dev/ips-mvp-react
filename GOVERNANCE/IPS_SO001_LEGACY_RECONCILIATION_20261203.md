# IPS-SO-001 — live historical reference reconciliation, 3 December 2026

Read-only aggregate queries on the existing legacy Atlas project and ips database. No names, emails, passwords, identifiers, private file bytes, financial references or message text were exported. The queries are aggregate observations, not a transaction-consistent snapshot; recheck after approved legacy freeze and verified backup before migration. No data writes, role changes, imports or deletions.

| Historical collection or relationship | Measured disposition |
|---|---|
| 4 legacy orders | TEST / Physical Goods. All 4 match a client. Preserve separately; quarantine as test, never import as academic revenue or obligations. |
| 3 professional service requests | One assigned, one in progress, one new. All 3 match clients. Preserve with accountable legacy owner; verify outstanding commitments before archival. Not academic commissions by default. |
| 2 SENT invoices, pending payment verification | Both match existing clients; neither resolves to orders, service requests or quote work references. Both lack financial position and grant references. Preserve and investigate source documents/obligations; no payment recognition, refund or write-off by assumption. |
| 1 stored file | Does NOT join orders; does join a service request and the quote work reference. Preserve as legacy service-request attachment; original bytes remain to be independently backed up and validated. Prior “unmatched file” assessment was incomplete. |
| 3 case messages | All 3 resolve to service-request and quote work reference, not order. Preserve the actual linked history; do not sever or duplicate. |
| 1 quote version and 1 work decision | Both resolve to a service request, not orders. Preserve version/consent provenance; acceptance or legal obligation still requires restricted record review. |
| 1 open support ticket | Both client and assigned administrator resolve. Retain the old responsible service and continuity until disposition; do not close merely because the replacement code is built. |
| 4 channel messages | All match a channel contact. The one channel contact has no linked client reference; do not infer identity or authorize outbound contact on that basis. |
| 148 client profiles | 56 join a legacy account, 91 unmatched, 1 missing. Separate identity ownership review; use verified email challenge, not imported passwords. |
| 40 Specialist profiles | 39 join a legacy account, 1 missing. Reverify professional evidence/consent; no automatic work authority. |
| 35 admin profiles | No nonempty account linkage in audited join. Retain history; rebuild only explicitly authorized hierarchy, never copy historical privileges. |
| 61 central accounts | 20 client-only, 3 writer-only, 36 linked to both, 2 with neither profile. Dual-profile linkage is not proof of misconduct or identity ownership; reconcile verified roles and consent without duplicating accounts. |
| payment records | Earlier measured studentpayments, studentrefunds, specialistpayouts, paymentoperations and workexpenses all zero. Pending invoices are not settled cash. |

## Corrected audit implementation
The old script used only order joins, misclassifying files/messages linked by legacy service-request references. The new read-only module separates exact order-only, service-request-only, cross-type ambiguous, unmatched, missing and duplicate matches; identity links likewise distinguish exact/missing/unmatched/ambiguous. It emits only allowlisted aggregate states and integer counts; unmeasured categories are not silently zero. Actual corresponding pipelines were executed against legacy Atlas (20 aggregate queries: 14 reference, five work and one profile classification). The local reference-module fixture and syntax check passed. The audit entrypoint's Node syntax check passed; the complete Mongoose command was not independently executed in this restricted environment.

## Remaining restricted reconciliation
Obligation resolution, restricted original-byte recovery and independent backup remain open, not newly discovered academic software defects. Reconcile the two invoices to authoritative legal/business records and the three legacy requests to preserved obligations before any migration. Keep the existing service and records accessible for authorized reconciliation; never reset, relabel as academic, or retire them by omission. Perform verified ownership/consent review and requalification for transferable identities. Owner's existing service credentials are separate from obsolete client password hashes and must be securely reused under approved cutover, not recreated or printed.
