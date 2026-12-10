# ADR-003: Environment-based API key authentication

**Status:** Accepted

## Context

Every API endpoint needs an auth check per the project's quality rules. However, the project
does not require a full user-management / session system. The auth needs to be simple enough for
a local development workflow while still protecting production endpoints.

## Decision

Use a single **environment-based API key**:

- The `API_KEY` environment variable holds the shared secret.
- When `API_KEY` is **set**, every `/api/*` route requires an `X-API-Key` header matching the
  value. Requests without it (or with a wrong value) receive `401 Unauthorized`.
- When `API_KEY` is **unset** (or empty), all `/api/*` routes are **open** — convenient for local
  development where the backend runs on `localhost`.

The key is read from the environment at server startup and documented in `.env.example`.

## Consequences

- **Positive:** Satisfies the per-endpoint auth requirement without a full auth system. Simple to
  configure and rotate.
- **Positive:** Local development is frictionless — no key needed when running locally.
- **Negative:** This is a shared secret, not per-user auth. It protects the API but does not
  provide identity or per-user access control. Acceptable for this project's scope.
- **Negative:** If `API_KEY` is accidentally left unset in production, endpoints are open. This is
  mitigated by the `.env.example` documentation and the Docker setup, which should always set it.
