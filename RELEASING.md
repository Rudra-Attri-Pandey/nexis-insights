# Release engineering — nexis-insights

## Versioning
Preserve the current manifest version until a release is approved. Use SemVer: patch for compatible fixes, minor for compatible features, major for incompatible changes. Use prerelease identifiers for explicitly approved previews. Keep package.json and the root package-lock.json version synchronized using npm version when a version is actually approved; do not overwrite existing tags.

## Release readiness checklist
- [ ] Verify existing tags and published releases; select an unused version.
- [ ] Review changes and update CHANGELOG.md with accurate release notes.
- [ ] Commit and verify a reproducible dependency lockfile; run npm ci.
- [ ] Run the existing API regression suite and verify the exact release commit in CI.
- [ ] Run npm audit --audit-level=high; resolve high and critical findings before any stable release.
- [ ] Verify security policy, deployment configuration, privacy controls, authentication and authorization where applicable, and rollback readiness.
- [ ] Review external integrations using synthetic data and separate test credentials.
- [ ] Obtain maintainer approval before tagging or publishing; publish notes with limitations and verification evidence.

## Current release posture
The lockfile candidate passed `npm ci`, the API regression suite, and the dependency audit in PR #11. Confirm these checks for the release commit and complete the preview smoke checks before approving a stable release.

## Preview smoke checks
Open the Vercel Preview deployment for the PR commit and confirm the home page and its static assets load. Using a synthetic empty JSON body, confirm `POST /api/auth/login` returns 400 with an error. Confirm `GET /api/auth/me` returns 401 without a session. Record the preview URL, commit, and results in the pull request.

## Rollback
Before release, identify the last known-good Ready production deployment by ID and commit in Vercel. Confirm it is available as a rollback target and record it in the release checklist. If verification fails, stop publication or restore the last known-good deployment using the platform's rollback mechanism. Never rewrite a published tag to hide a failure; document corrections transparently.
