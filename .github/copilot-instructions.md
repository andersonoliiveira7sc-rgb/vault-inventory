# Repository workflow

For every user request that changes project files:

1. Run `npm run build` and any relevant checks.
2. If validation succeeds, commit only the files changed for that request on `main`, then push the commit to `origin`.
3. Use a concise commit message and include the required Copilot co-author trailer.
4. Never include unrelated existing changes or secrets. If validation fails, authentication is unavailable, or the remote branch has diverged, do not push; report the blocker.

Vercel production deployments are expected to run from pushes to the connected GitHub repository. Do not deploy unrelated projects or use a different Vercel project.
