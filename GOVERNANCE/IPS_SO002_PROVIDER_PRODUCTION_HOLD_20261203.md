# IPS-SO-002 — provider and production readiness, HOLD

3 December 2026. No subscription upgrade, provider mutation, live send, deployment or domain change authorized by this document. Keep public review fictional. Production proposal remains render.ips-academic-final-production-stack.yaml; unapplied Blueprint. Existing approved credentials remain in existing secure provider/service settings; never export into source/logs. Exact deployment and production activation require separate approval.

## Prepared configuration and measured boundaries

- Existing free review service: exact qualified source via manual specific commit (see coordinated Owner review). Existing dedicated review Atlas, credentials and hostname. No cost increase from changing review source, subject to existing account usage limits; do not upgrade.
- Production application: proposed Frankfurt private-service-linked Dockerfile.ips-academic-production, Starter 0.5 CPU/512 MB as initial sizing candidate only, auto-deploy off, health endpoint and exact-source admission. Confirm real load/memory headroom (particularly 20 MiB uploads) before approving; not a worldwide capacity guarantee. Keep old official service for rollback.
- Atlas: existing ips-academic-prod Frankfurt cluster presently FREE and previously observed without DB users. Candidate M10 10 GB default, scoped production app read/write only to ips_academic_services_2026; separate restricted migration and backup identities, no shared legacy credential; TLS, narrowly authorized egress/access list, backup policy and independent restore. Actual regional calculator quote and backup schedule/usage must be confirmed before upgrade. Free tier backup subscription is not adequate evidence of capacity or point-in-time recovery.
- ClamAV: proposed private Frankfurt service 2 CPU / 4 GB with 4 GB signature disk, TCP 3310 private only, healthy signature update, fail closed. Current genuine engine clean/EICAR/outage evidence on exact product tree is retained; not proof of installed production scanner.
- Offsite: existing backup runner AES-256-GCM authenticate-before-restore; dedicated versioned private S3 bucket/prefix with block-public-access, separate least-privilege backup writer/readback and restore credentials, externally held encryption key, unique object keys, no plaintext archive. Daily Render cron 02:00 UTC, monitor missing/failed backup and independently restore to different DB. Current CI used disposable storage provider, not a real AWS receipt. Existing actual account/bucket and storage retention/traffic not verified; no bucket created.
- Resend: reuse established sender/API credential via secure service reference to existing Render legacy service; new exact staging webhook needs its own signing secret and approved recipients. Verify automated real registration verification, resend, recovery, signed callbacks, delivery/bounce/suppression and privacy/no case content. Provider receipt is not read receipt.
- Telegram: preserve existing operational bot and webhook; staging must use a distinct authorized bot per existing fail-closed staging rule. No re-pointing live bot. Verify getMe and exact staging webhook, one-use link to private chat, incoming and outgoing written message, role-controlled inbox, revocation, dedupe, retry and recipient protections.
- Monitoring: health, Mongo connectivity/storage/backup age, scanner availability/signature age, queue/backlog and delivery failure alerts, backup exit status + remote readback, rollback release SHA and DNS/HTTPS check. No live monitoring coverage asserted.
- Production admission: real provider evidence, legacy reconciliation, independent recovery, signed scenario decisions and owner approval; official domain cutover separately authorized. Payment disabled.

## Existing isolated provider evidence and targeted external closure

Source 44e4e45c26fcbcdded822a3fa8aa97743c24d7d7 contains verify-communication-consent (35 authority checks), verify-delivery-lease (9 real Mongo fencing cases), verify-migration-preflight, verify-staging-boundary, lifecycle signed Resend synthetic webhooks and Telegram private linking, replay, revocation and retries, browser Communications Manager/Staff separation, genuine ClamAV. Retain all. Real staging cannot be replaced by synthetic proof. probe-real-providers.mjs verifies configured sender domain, bot identity and exact callback, genuine scanner, optionally an explicitly approved email recipient. It does not claim delivery/read and does not send Telegram. Real staging must exercise actual app registration/recovery and linked bot workflows separately. Current script requires all providers configured together; do not bypass gates or fabricate missing values. Connected Render tool cannot execute a secure staging shell or retrieve existing secret values as secure bindings directly for this task. No live provider calls executed. Distinct test bot and approved mailbox/webhook secret must be available in secure environment; existing operational credentials not discarded. Staging scanner may share proposed private production scanner only once approved and isolated from real customer content. This exact external configuration remains HOLD.

## Public pricing inputs checked, USD monthly unless specified

| Proposed component | Published rate / calculation |
|---|---|
| Existing free review | $0 additional plan fee, subject to account usage |
| Production Starter web compute | $7 |
| Private 2c-4g ClamAV | $85 |
| Signature disk 4 GB x $0.25/GB | $1 |
| Scheduled backup cron | $1 minimum, metered active runtime (actual runtime and egress TBD) |
| Render subtotal at minimum | $94, excludes existing live service, workspace tier/overages and extra staging/runtime |
| Atlas dedicated M10 public starting rate | $0.08/hour x 730 = $58.40 illustrative starting estimate, NOT confirmed Frankfurt account quote; backups/storage/egress separate |
| Combined illustrative base | $152.40 before variable/region/backup/provider/monitoring/tax costs; not an approval-ready fixed total |
| Resend existing plan | retain; public Free $0 3,000/month, 100/day; Pro $20 50,000/month, $0.90 per additional 1,000 if enabled. Verify existing subscription and actual limit before any change |
| Telegram ordinary bot integration | no new plan assumed; no new bot or optional paid broadcast authorized |
| S3 | actual Frankfurt storage, PUT/GET/readback/restore traffic and version retention costs depend on measured archive size and retention; no fixed total asserted |
| Domain/DNS | reuse existing, renewal and any existing subscription not verified; no purchase |

Public sources checked: https://render.com/pricing (2c-4g, disks); https://render.com/hosting/docker (Starter); https://render.com/docs/cronjobs (minimum); https://www.mongodb.com/pricing and https://www.mongodb.com/docs/atlas/billing/cluster-configuration-costs/ (Atlas); https://resend.com/pricing ; https://aws.amazon.com/s3/pricing/ . Exact production bill cannot be calculated honestly until actual region-specific Atlas quote, retention/backup size, cron runtime, provider plan, transfer and workspace allowance measured. Do not present $152.40 as guaranteed or authorize spend. Production requirements will need exact source-specific qualification and an owner-reviewed final quote.
