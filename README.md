# Mackworth Clock Test + Mind Wandering Questionnaire

Web application created as a diploma project.
## Live demo
- OrbitSat (online): https://orbitsat.vercel.app/

## Data / output
- Task and questionnaire results are stored in PostgreSQL via Prisma (see schema and migrations in the repo).

## Stack
- Next.js (App Router) + TypeScript
- Prisma ORM
- PostgreSQL (local, Neon, Supabase, etc.)
- Tailwind CSS

## Requirements
- Node.js 20 LTS (or newer)
- PostgreSQL database URL

## Local setup (fresh clone)
1. Install dependencies:
   ```bash
   npm ci
   ```
2. Create env file:
   - Windows PowerShell:
     ```powershell
     Copy-Item .env.example .env
     ```
   - macOS/Linux:
     ```bash
     cp .env.example .env
     ```
3. In `.env`, set at least:
   - `DATABASE_URL`
   - `ADMIN_PASSWORD`
4. Generate Prisma client:
   ```bash
   npx prisma generate
   ```
5. Apply migrations:
   ```bash
   npx prisma migrate deploy
   ```
6. Start development server:
   ```bash
   npm run dev
   ```

App URL: `http://localhost:3000`

## Production build
```bash
npm run build
npm run start
```

## Notes for reviewers
- `.env` is ignored and must not be committed.
- `.env.example` is committed on purpose as a setup template.
- If you use Neon, use your own database/project credentials.
