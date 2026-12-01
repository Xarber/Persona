# Persona active tasks

Scope comes from the original Studio brief, the subsequent request to verify browser and native behavior, the authorized X-Center publication, and the current UADS (§§51–52). The Studio roadmap expands the authoring backlog. Git history records order within each item.

| ID | Order and priority | Task and dependencies | Status and evidence |
| --- | --- | --- | --- |
| PERSONA-001 | 1 · high | Build the portfolio Studio and finish remaining editor, asset, publishing and synchronization work | In Progress. The create/edit/publish/export path exists. Page ordering is implemented and passed a Chrome regression covering navigation order, undo/redo and reopening. A separate page navigation label is implemented for both menus. Desktop and mobile renderer tests passed. Chrome at 390 px verified opening the mobile menu and its custom current-page link. Chrome touch emulation verified editing the label, seeing it in the mobile menu, and retaining it after reload. Continue the remaining editor roadmap. See [roadmap](../studio/docs/ROADMAP.md) for outstanding implementation and [test inventory](../studio/docs/TESTING.md). |
| PERSONA-002 | 2 · high | Verify real browser use and provide mobile counterparts where supported | In Progress. Responsive browser editor exists (92ee8ab). Physical PWA installation and upgrade are unverified. The root Expo app is a starter. A native Studio target is a prerequisite for native package workflows. |
| PERSONA-003 | 3 · high | Publish on X-Center with dedicated production service and built-in endpoints | In Progress. The public repository and dedicated deployment were verified at 998b4eb. HTTPS health and management access recovered. Next, stage the hosted build on isolated loopback ports, check disk headroom and retain rollback before promoting. See [hosting and rollback](../studio/docs/XCENTER.md). |
| PERSONA-004 | 4 · high | Verify builds and maintain UADS quality checks and objective evidence | In Progress. Bootstrap at 8a6f88a. Source-only checks run on testing pushes. Coverage, broader security and accessibility evidence remain open. See [requirements](UADS_REQUIREMENTS.md). |
| PERSONA-005 | 5 · normal | Bring first-visit installation, onboarding and capture tooling up to current UADS | In Progress. Root landing and remembered entry exist. Landing install action is implemented. First-run onboarding, isolated screenshot fixtures and reproducible captures remain to be implemented. Native release downloads depend on a native Studio target and published artifacts. |
| PERSONA-006 | 6 · normal | Complete developer tooling, changelog and release verification | Queued. Device-local Ideas require an authorized export. The repository Ideas collection is empty. The hosted profile intentionally hides developer controls per the production request. Review developer server switching in the self-hosted profile and release metadata against the [roadmap](../studio/docs/ROADMAP.md). |

| PERSONA-007 | 7 · normal. Advanced at the user's request | Integrate X-Center ID for settings sync, portfolio sync, service data, and saving exports to global files. Implement the backend at the registered callback. | Implemented for source validation. The managed SDK creates the OIDC flow and the issuer accepted the exact HTTPS callback path. Settings and portfolio copies require `app_data`, global exports require `files_write`, and private deployment records require an administrator-verified database key. The root-only appliance configuration is prepared. Stage the sole-provider implementation in PERSONA-008 at the exact callback once the appliance can be managed. Then test live consent, token exchange, and storage with an isolated account. Encrypted grants are now browser-scoped and are cleared on sign-out. Managed SDK rotation is implemented and tested with concurrent requests and a lost reply. Verify provider consent and rotation on the hosted build. Service-key verification and media restore across separate Studio instances remain open. |
| PERSONA-008 | 8 · high. Advanced as a prerequisite to hosting PERSONA-007 | Use X-Center ID as Persona's only account service without duplicate workspace identities. Keep local editing available without an account. | Implemented. The backend and UI have one sign-in path. Regression tests cover new workspace enrollment, stable ownership across sign-ins, migration in place, retired credential endpoints and local editing without provider access. Hosted promotion needs a verified inventory of legacy workspace owners, an isolated staged callback and a real-provider smoke test. Appliance SSH timed out on the known overlay endpoint and the observed LAN route. |

| PERSONA-010 | 10 · high | Request Stay signed in and consolidate account settings into the managed card. | Implemented. The managed SDK requests `offline_access` and provider consent. Chrome fixture tests cover one account card, access to sync and sessions, and sign-out. Deployed as `dcc23a0`. Public health and Chrome handoff passed. Check the provider consent screen and the signed-in UI using an authenticated browser. |

## Usage checkpoint — 26 November 2026

UADS §0 paused new work at 05:39 CET. The five-hour window had 0% remaining and resets on 26 November at 09:58 CET. The weekly window had 41% remaining with no reset credits, below the 55% minimum for the time remaining. Its scheduled reset is 2 December at 15:33 CET. Recheck both windows before resuming.

- The source branch was synchronized at `6ec7df3`. Four browser-report PNGs were already modified in the working tree. Review their provenance before including them in any commit.
- PERSONA-001 resumes with a focused mobile page-navigation regression on the existing build, then the separate navigation label. The desktop page-order regression passed. The interrupted broader browser run lacks a confirmed final result.
- PERSONA-003 has an existing candidate image for `6ec7df3`. The prior staging probe received a connection reset before health could be confirmed. Check the live deployment and reuse the existing image for an isolated staging retry with readiness polling and container logs. Assess §§8, 24 and 43 before any new build or promotion.
- Preserve PERSONA-002 and PERSONA-004 through PERSONA-006. Apply the revised onboarding, screenshot provenance, and changelog requirements in §§16–17, 37, 40 and 44 to the relevant queue items when work resumes.


## X-Center ID continuation — 27 November 2026

The user prioritized PERSONA-007 and supplied the callback pattern
`<service>.xcenter.it/api/account/callback`. Persona mounts the corresponding
backend route at `https://persona.xcenter.it/api/account/callback`.
The issuer returned 303 into its authorization flow for that exact URL.
The developer portal required a signed-in browser session. Administrator
verification and a service database key are still unverified. The prior candidate
image predates the integration and cannot validate the new callback.
Under UADS §8, finish independent preparation and source work before building
a new hosted candidate. See [integration details](../studio/docs/features/XCENTER_ID.md).

## Usage checkpoint — 27 November 2026

UADS §0 paused new work at 13:28 CET. The five-hour window had 7% remaining
and resets on 27 November at 18:16 CET. The weekly window had 43% remaining,
with zero reset credits, and resets on 3 December at 12:07 CET. Recheck both
windows before starting new work.

- PERSONA-007 source validation passed. The new callback and protected
  appliance configuration are ready for staging. Production still returns 404
  on this route. Live consent, token exchange, synchronized storage, global
  Files, and the administrator-verified service database key remain open.
- Resume by checking the latest source CI run and exercising the custom
  navigation label in the mobile Studio browser editor. Continue independent
  work in queue order before staging the hosted candidate under §8. Then test
  the exact public callback and account flows using isolated test data.
- The four pre-existing screenshot changes remain outside the commits.

## Usage checkpoint — 30 November 2026

UADS §0 paused new work at 17:43 CET with 8% remaining in the five-hour
window, scheduled to reset at 22:30 CET on 30 November. The weekly window had
28% remaining and no reset credits. Its scheduled reset is 3 December at
12:07 CET. Recheck both windows before starting new work.

- Source implementation of sole-provider authentication is on testing in
  `6813a98`, browser-scoped grant isolation in `ee218be`, and secure cookies
  in `beae2c2`. Source CI runs 46464511016 and 46464962078 passed. Latest
  cookie hardening passed local types and 42 tests. Chrome evidence covers
  selected local workflows, not provider consent or native execution.
- Resume PERSONA-007 with managed SDK refresh rotation for the browser-scoped
  grants, including revoked, concurrent and lost-response cases. The exact
  production registration accepted an authorization request with
  `offline_access`. Check actual consent and renewal before claiming it works.
- For PERSONA-003 and PERSONA-008, retry verified appliance guest access and
  read the legacy workspace inventory and storage capacity. Public production
  still serves `998b4eb` and the callback returns 404. Stage only when §8
  permits it. Keep the other outstanding queue entries and the unrelated four
  screenshot modifications.

## 1 December 2026 deployment and usage checkpoint

- PERSONA-003 and PERSONA-008: deployed `806022e` with X-Center ID as the only
  hosted provider. Restored the rollback backup into isolation and checked data
  integrity. The public browser and account-route checks passed. See the
  [verification report](reports/compliance/persona-2026-12-01.md).
- PERSONA-009: fix the signed-in profile username and photo reported by the
  user. `451b3b2` passed local account tests and deployed successfully. Public health returned
  the exact revision and the avatar route required a session. Resume by
  verifying the signed-in Settings card and avatar. Root free space was approximately 1.4 GB after
  retiring the obsolete candidate image. Preserve both working rollback images.
- PERSONA-007: hosted renewal, sync, global Files and service-owned records
  still need account-level verification. The service key is absent.
- UADS §0 checkpoint at 3% remaining in the five-hour window, resetting
  2 December at 02:54 CET. The weekly window was ignored at the user's request.
