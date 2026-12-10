# apps/admin — EverVow administrative portal (planned)

Next.js, per blueprint §5–6. Not scaffolded yet. Every staff action goes through `packages/auth` `authorize()`; sensitive permissions need a stated reason and are written to `audit_events`.
