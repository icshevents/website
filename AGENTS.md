<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## ICSH membership rules

Follow [the live membership rules](docs/MEMBERSHIP-RULES.md) for sign-up, renewal, and updates to Zoho Bigin. Change these rules only when the ICSH owner explicitly requests a change. Run `pnpm test:membership-policy` before releasing a membership change.

## Website releases

For every approved website source change, commit the tested change to `icshevents/website` on `main` and deploy that exact commit to the existing Vercel `website` project's Production environment. Use the approved release assets and keep private assets and credentials out of the public repository. Before reporting the change as complete, verify that `icsh.org.uk` points to a ready production deployment for the same GitHub commit and smoke-test the affected pages. Report any blocker that prevents the code from being committed or going live.
