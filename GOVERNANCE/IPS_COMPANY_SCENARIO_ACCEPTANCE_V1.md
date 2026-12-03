# IPS Academic Services — Company scenario acceptance authority

This file is a **coverage register, not a release approval**. The scenarios are business requirements across the entire IPS company. Their default status is NOT_INDIVIDUALLY_ADMITTED until source-bound positive and negative tests, genuine external provider witnesses when required, and owner inspection are attached. Payment scenarios remain PAYMENT_DEFERRED. An earlier green aggregate suite never makes all rows green. Prepayment workflows may use fictional isolated settlement, clearly labeled; never misstate collected money.

## How to close a scenario
Record the scenario ID, immutable source SHA, exact test result, environment, user role, case state, authorized/forbidden behavior, screenshots or actual file/DB checksums where appropriate, external-provider receipt when required, and the reviewer/date. Only then admit its effective status through the independently signed acceptance ledger. Reopen a passing scenario if later design changes invalidate its evidence. The checked-in CSV remains the immutable default coverage register; the signed ledger is the authoritative overlay, never a constructor-authored green status.

The machine-readable coverage below is intentionally conservative. It enumerates **all 409 scenarios** in the owner’s 22 November operating register, and prevents blanket claims that thousands of edge states passed because one automated browser test was green.

## Audit boundaries
- **Synthetic free review**: fictional users and documents; workflows are inspectable but no external provider or real payment proof.
- **Production-provider staging**: true Resend/Telegram/ClamAV witnesses and negative states; separate data and separate Telegram bot.
- **Production**: source-bound release acceptance, genuine backup/restore, actual role journeys and owner approval.
- **Payment final phase**: real charging, refunds, payouts, accounting and tax proof only after explicit authorization.

See the sibling CSV for individual case IDs, acceptance class, owner and honest status.

## Controlled individual admission (independent of CI)
The independent supervisor retains the Ed25519 signing key, trusted public-key file and decision ledger outside the constructor-controlled checkout. Normal CI is coverage-only and cannot assert admission. In the independent verification environment, set IPS_SUPERVISOR_PUBLIC_KEY_FILE to the externally trusted public key and IPS_SUPERVISOR_ADMISSIONS_FILE to the signed JSON envelope, then run node scripts/verify-scenario-register.mjs from academic-company. The verifier binds the decision to git HEAD and the SHA-256 of the original register. Do not configure this trust anchor from a constructor branch, accept a key supplied by the ledger, or use disposable test keys for acceptance.

The envelope contains payload (exact UTF-8 JSON string) and signature (base64 Ed25519 signature over those bytes). Payload fields: version=1, targetCommit, registerSha256, reviewer, reviewedAt (ISO datetime), admissions (individual records). Each record: scenarioId, evidenceSource, environment, role, caseState, authorizedBehavior, forbiddenBehavior, evidence (array of kind, reference, sha256, result=PASS). Kinds follow the existing acceptance classes: database/browser/negative/owner_inspection; provider/privacy/retry/owner_inspection; or procedure/drill/owner_inspection. A reviewed artifact may support several individually mapped scenarios; no redundant execution is required. The supervisor must actually inspect the referenced artifacts and their hashes before signing; this verifier checks signed decisions, not remote artifact contents. Earlier source evidence may be retained by explicit carryForwardReason after independent source-impact review. A new source needs a signed decision for that source, not a blanket re-test. Missing, stale, duplicated, tampered, payment or unsupported records fail closed. Admitted and remaining IDs are emitted separately; this is not production release authorization. No actual admissions are created by the constructor or by fixture tests.


### Source lineage and demonstrated regression
Every admission also records nonempty prerequisites. Earlier evidence must be verified by Git as an ancestor of the actual target checkout (use a full independently controlled clone), and the signed review must explain why the affected dependencies did not invalidate it. Signed invalidations are optional in the envelope: each has scenarioId, priorAdmittedSource, priorDecisionReference, priorDecisionSha256, regressionSource (exact target), reason, regressionEvidence (reference, sha256, result=FAIL). Prior decisions must be independently retained and checked by the supervisor. Conflicting or duplicate admissions/invalidations are forbidden. Missing evidence is never itself a demonstrated regression. The independent ledger is still the only authority for actual admission/invalidation.
