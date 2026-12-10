# ADR-004: Vite + React + TypeScript + Tailwind frontend

**Status:** Accepted

## Context

The project needs a dashboard with charts, a query console, and a data table. The user selected
**Vite** (not a Next.js placeholder) for the frontend, with React, TypeScript, and Tailwind CSS.
Charts use Recharts; icons use @phosphor-icons/react.

## Decision

Use **Vite** as the build tool and dev server, **React 19** with **TypeScript**, and **Tailwind
CSS** for styling. The backend is a separate Node.js HTTP server (not embedded in the Vite
process). Vite's dev server proxies `/api` requests to the backend on port 8787.

- `src/` — frontend source (pages, components, hooks, API client)
- `server/` — backend (API, HQL engine, ETL, migrations)
- `shared/` — types shared between frontend and backend

## Consequences

- **Positive:** Vite provides fast HMR and a lightweight dev experience. No SSR complexity.
- **Positive:** The frontend and backend are cleanly separated — the backend can run independently
  and the frontend can be deployed as static files behind any CDN.
- **Positive:** Tailwind enables a consistent design system with custom properties for the dark
  theme, spacing, and easing.
- **Negative:** The frontend and backend must be started separately (or orchestrated via
  `docker-compose`). Vite's proxy handles this in dev; in production, the static build is served
  by the same container or a CDN with `/api` proxied to the API server.
- **Negative:** SSR/SEO is not available. Acceptable for an internal analytics dashboard.
