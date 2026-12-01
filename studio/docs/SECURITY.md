# Security architecture

## Trust boundaries

The administration application and published websites use separate listeners and production origins. Cookies are host-only, HttpOnly, SameSite=Strict and Secure in production. Persona stores only SHA-256 hashes of session tokens. Private routes check authenticated ownership. API mutations require an exact allowed Origin. New authentication, credential management, passkeys and recovery are delegated to X-Center ID. Historical credential columns are retained for rollback and are never used to authenticate by this version.

Imported projects are data, never executable packages. Zod rejects arbitrary props, unsafe URL schemes and unsupported node types. Text is HTML-escaped; styles use a whitelist. Canvas/preview frames are opaque-origin sandboxes and communicate through checked window/channel pairs. The output contains only host-controlled interaction scripts. Arbitrary JavaScript, HTML embeds, custom font files and SVG uploads are deliberately unsupported.

## Media and package limits

Uploads are limited to 12 MB; images decode with a 40-megapixel limit, rotate/resize and re-encode to WebP. Original bytes are retained outside privileged document routes. PDF headers are checked and API responses use attachment/sandbox headers. Generated files are UUID-named. Private asset references are checked against the owner before save/build/export. The library caps at 500 assets/256 MB and accounts at 100 websites; these controls are not a substitute for instance-wide disk monitoring.

Editable ZIPs are bounded by compressed size, entry count, per-entry expanded size and total expanded size before extraction. Asset digests must match; files are never extracted to arbitrary supplied paths. Imports do not enable code. The initial UI import of local project packages follows equivalent document and image validation, although a malicious browser user can always modify their own local IndexedDB.

## Publishing and domains

Published artifacts are immutable, prepared before activation, and served through database pointers. Failed jobs preserve working publications. Public contact forms require a published contact component, bounded input, rate limiting and an empty honeypot; messages are private and rendered as text in the inbox. Forms are intentionally public submission endpoints and do not receive account privileges.

DNS ownership uses unique TXT proof, not routing alone. CNAME routing and freshness are checked independently. The Caddy certificate ask endpoint cannot authorize arbitrary hostnames without an active publication and recent ownership proof. Removing assignments revokes application routing. See DOMAINS.md for apex and external-testing limitations.

## Operator requirements and residual risks

Use HTTPS, separate hostnames, X-Center ID enrollment restricted where appropriate, encrypted backups and an unprivileged runtime. Only the proxy should be network-exposed in production. The bundled configuration overwrites forwarded headers; enable TRUST_PROXY only behind that trusted single hop. Do not place editor and user content on the same origin.

Rate limits are process-local; a multi-replica deployment needs shared abuse controls. Current worker recovery supports one worker, not distributed leases. Outbound media URLs may disclose a visitor's network address to their chosen provider; only uploaded/copied assets are guaranteed self-contained. SVG/script rejection and security tests are targeted controls, not a claim of a complete penetration test. Dependency audit results are recorded in reports/VALIDATION.md, not assumed permanent.

## Development-server files

The Vite configuration preserves its sensitive-file deny defaults and adds both the private runtime directory and the .data namespace. It excludes runtime/build/test artifacts from watching so publishing does not reset an active editing session. A real middleware test checks ordinary and /@fs requests return 403 while a public icon still loads. Follow [Vite filesystem restrictions](https://vite.dev/config/server-options#server-fs-deny); never place DATA_DIR inside the public asset directory, which Vite intentionally serves without this filter. Production serves only the built distribution directory.

## X-Center ID trust boundary

The protected assets are existing Persona workspaces, provider grants, account
preferences, and private portfolio and export copies. A linked provider identity
must match its validated issuer and subject. Browser cross-site requests,
replayed callbacks and email collisions cannot authorize account linking.
Provider responses, including saved documents, remain untrusted and are
validated before restore. Concurrent replacements use provider revision checks.
The authenticated Persona workspace controls which portfolios and media a user
can export. Verified service storage uses a separate backend-only key.

OAuth transactions expire after ten minutes. The callback consumes the browser’s
transaction once. Legacy migration requires the initiating session, revokes older sessions,
and keeps ownership on the same workspace ID. Unique provider subjects and a
provisioning hold for unresolved legacy workspaces prevent duplicate identities.
AES-256-GCM binds short-lived saved access tokens to the Persona owner ID
and browser session ID. For opted-in sessions, Persona claims refresh with a
conditional database update before exchanging the token. A worker interruption
or ambiguous provider error cannot cause the old token to be replayed. A
completed refresh updates the grant only while the same session remains active.
Revocation and session expiry remove the corresponding saved grant.
Revocation and consent are enforced by X-Center ID. The Persona proxy suppresses
callback access logging. Deployment validation must check that any other proxy
also omits callback query strings. See [the integration guide](features/XCENTER_ID.md)
for the live verification and migration gaps.
