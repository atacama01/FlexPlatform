# Flex Store Project Instructions (OpenCode)

These are permanent project-level instructions for OpenCode sessions in this repository. Preserve and follow them for all future tasks.

## Project context
- Existing stack/architecture (preserve unless the user explicitly approves a change): React + TypeScript + Vite frontend, Supabase (database/auth/RLS/storage), Cloudflare Pages Functions/API layer, Tailwind-based styling.
- Do not create a new project or restructure the architecture without explicit user approval.
- Preserve existing coding conventions, naming patterns, and project structure.

## Installed Agent Skills workflow (required)
1. **Automatically inspect and use relevant installed skills before starting any task.** Do not skip applicable skills because a task seems small.
2. **Read the actual `SKILL.md` instructions before using a skill.** Do not assume a skill's capabilities from its name alone. Skill files are installed under `.opencode/skills/<skill-id>/SKILL.md`.
3. **When a task involves multiple areas, combine all relevant skills** instead of relying on only one.
4. **Before implementing a task, briefly identify which skills you will use and why**, then proceed according to the user's instructions.

## Skill selection by task area

### Frontend design / UI / UX / layout / components / styling / animation / visual improvements
Prioritize:
- `frontend-design`
- `web-design-guidelines`
- `vercel-react-best-practices`
- `vercel-composition-patterns`

Use additional relevant UI/design skills when applicable (e.g. `ui-ux-pro-max`, `ui-styling`, `design-system`, `brand`). For design tasks, aim for a distinctive, modern, premium, youthful visual identity. Avoid generic AI-generated layouts. Prioritize usability, responsive design, accessibility, and performance.

### Supabase / database / auth / RLS / multi-tenant features
Use:
- `supabase`
- `supabase-postgres-best-practices`
- Relevant Supabase security/audit/pentest skills as applicable (e.g. `supabase-audit-*`, `supabase-extract-*`, `supabase-pentest`, `supabase-report`, `supabase-detect`) when reviewing or changing security-sensitive behavior.

### Cloudflare Pages Functions / APIs / deployment-related development
Use relevant Cloudflare skills as applicable:
- `workers-best-practices`
- `workers-development`
- `wrangler`
- `cf-cli`
- `frameworks-on-cloudflare`

### Vite / React testing / application quality
Use relevant skills as applicable:
- `vite`
- `vitest`
- `webapp-testing`
- `vercel-react-best-practices` / `vercel-composition-patterns` for React code quality

## Safety and change boundaries
- Preserve the existing project architecture and coding conventions unless the user explicitly approves architectural changes.
- Do not install additional skills or dependencies unless the user explicitly requests or approves it.
- Do not make unrelated refactors or destructive changes.
- For security-sensitive areas (auth, RLS, secrets, multi-tenant isolation, order/payment flows), prefer careful, minimal, verified changes and call out risks.
- When asked for analysis/review only, do not modify application code/config/data.