# Omizje

Omizje is a self-hosted event planner for birthdays, family lunches, dinners, weddings, picnics, parties and business events. The interface is in Slovenian.

- **Organizers** create events, invite guests and track replies (*Prihaja / Ne prihaja / Morda / Brez odgovora*). They manage who brings what, design the seating plan and post announcements.
- **Guests** need no account. Each guest opens a personal link, answers in a few seconds and can change the answer later. They pick what they bring and see only what the organizer has published.

## Features

- **Events:** type, date and time, location, cover image, RSVP deadline, capacity, plus-ones/children rules, visibility settings, duplication, and a calendar file (`.ics`) for guests.
- **Guests:** households on one invitation, groups, VIP, private notes, dietary needs and allergies, and CSV import/export. Invitation links and QR codes, RSVP reminders (by e-mail when SMTP is configured), and realtime updates.
- **Kdo kaj prinese (who brings what):**
  - Categories, quantities and deadlines.
  - Guests claim and release items.
  - Slots are row-locked on the server, so an item can never be overbooked.
- **Seating plan:**
  - A real floor-plan editor with zoom/pan, grid snapping and alignment guides. Move, rotate, resize, duplicate and align tables and elements, with undo/redo and autosave to PostgreSQL.
  - Table shapes: round, square, rectangular, banquet, oval and half-round. Room elements: dance floor, stage, bar, buffet, DJ, doors and windows.
  - Drag guests (or whole households) onto seats. Lock seats and mark them reserved or unavailable.
  - Rules: sit together, sit apart, or assign to a table.
  - The suggestion feature fills only open, unlocked, empty seats. It never moves a guest you placed yourself.
  - Print view, PDF and CSV export, and a published plan for guests (hidden, own seat only, or full).
  - Phones get a simplified tap-guest-then-tap-seat mode.
- **Announcements:** shown on the guest page. E-mail is sent only when SMTP is configured; the app shows what was actually delivered and never claims a notification was sent otherwise.
- **Budget, photo gallery, PWA:** the app is installable and shows an offline notice. Pages with guest data are never cached.

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Radix primitives, Drizzle ORM, PostgreSQL 16, zod, pdfkit.

- Realtime updates use PostgreSQL `LISTEN/NOTIFY` and Server-Sent Events.
- There are no paid services or third-party trackers.

## Local development

Requirements: Node.js 22 and PostgreSQL 16.

```bash
cp .env.example .env            # adjust DATABASE_URL if needed
createdb omizje                 # or: psql -c "create database omizje"
npm ci
npm run db:migrate
npm run dev                     # http://localhost:3000
```

| Script | Purpose |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js dev server, production build, production server |
| `npm run typecheck` | TypeScript check |
| `npm run db:generate` | Create a migration after changing `src/lib/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm test` | Unit tests (seating geometry, editing operations, suggestion) |
| `npm run test:integration` | Database tests (overbooking, seating save, permissions). Needs `TEST_DATABASE_URL` pointing to a disposable, migrated database. |
| `npm run test:e2e` | Playwright end-to-end test against a running instance (`E2E_BASE_URL`, default `http://localhost:3000`). It registers a new organizer, or signs in with `E2E_EMAIL` / `E2E_PASSWORD`. Registration is rate-limited per IP. |
| `npm run user:reset-password -- ana@example.com` | Set a new random password for an organizer and sign them out everywhere |
| `npm run icons` | Regenerate app icons from the brand mark |

To run the integration tests:

```bash
createdb omizje_test
DATABASE_URL=postgres://…/omizje_test npm run db:migrate
TEST_DATABASE_URL=postgres://…/omizje_test npm run test:integration
```

## Deployment on Hetzner (Docker)

A single small cloud server is enough (e.g. CX22, Ubuntu 24.04). Everything runs from `docker-compose.yml`:

- `db`: PostgreSQL 16 with a persistent volume.
- `app`: Omizje. It applies pending migrations on start and listens on `127.0.0.1:3000`.
- `caddy` (optional, profile `https`): HTTPS with automatic Let's Encrypt certificates.

1. **Server**
   ```bash
   apt update && apt install -y docker.io docker-compose-v2 git ufw
   ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable
   ```
2. **DNS:** point an `A` (and `AAAA`) record for your domain to the server.
3. **Code and configuration**
   ```bash
   git clone <repository> /opt/omizje && cd /opt/omizje/omizje
   cp .env.example .env
   ```
   Set at least these values in `.env`:
   ```ini
   APP_URL=https://omizje.example.com
   DOMAIN=omizje.example.com
   POSTGRES_PASSWORD=<openssl rand -hex 24>
   ALLOW_REGISTRATION=true
   ```
   `DATABASE_URL` and `UPLOAD_DIR` are set by Compose and need no change.
4. **Start**
   ```bash
   docker compose --profile https up -d --build
   docker compose logs -f app
   ```
5. **Create your organizer account** at `https://<domain>/registracija`. If nobody else should be able to sign up, set `ALLOW_REGISTRATION=false` and run `docker compose --profile https up -d`.

Without the `https` profile the app is reachable only on `127.0.0.1:3000`, for use behind your own reverse proxy. Keep `APP_URL` on `https://` in production: it is used in invitation links and QR codes, and it enables secure cookies.

### Updates

```bash
cd /opt/omizje && git pull && cd omizje
docker compose --profile https up -d --build
```

Migrations run automatically when the new container starts.

### Backups

Two things need backing up: the database and the uploaded images. Example nightly job (`crontab -e`):

```cron
15 3 * * * cd /opt/omizje/omizje && docker compose exec -T db pg_dump -U omizje -Fc omizje > /var/backups/omizje-$(date +\%F).dump
30 3 * * * docker run --rm -v omizje_uploads:/u -v /var/backups:/b alpine tar czf /b/omizje-uploads-$(date +\%F).tar.gz -C /u .
```

To restore the database:

```bash
docker compose exec -T db pg_restore -U omizje -d omizje --clean --if-exists < omizje-YYYY-MM-DD.dump
```

Copy the backups off the server as well (e.g. Hetzner Storage Box via `rsync`).

### Password reset

To reset a password without e-mail:

```bash
docker compose exec app node scripts/reset-password.cjs ana@example.com
```

The new password is printed once, and all of that organizer's sessions are signed out. With SMTP configured, organizers can also reset their password themselves through *Pozabljeno geslo*.

### E-mail (optional)

E-mail needs the `SMTP_*` variables in `.env`; any SMTP provider or your own mail server works. It covers invitation e-mails, RSVP reminders, announcement e-mails, RSVP notifications to the organizer and password resets.

Without SMTP the app still works fully: you share links yourself (copy, QR code), and the interface states that no e-mail is sent.

## Security and privacy

- **Organizer accounts:**
  - Passwords are hashed with scrypt.
  - Sessions are random tokens, and only their hashes are stored. Cookies are HTTP-only, `SameSite=Lax`, and `Secure` on HTTPS.
  - Sign-in and other sensitive actions are rate-limited.
- **Guest links:** each invitation has a unique, unguessable token. A guest can only read and change their own invitation. The organizer can regenerate a link at any time.
- **Server-side checks:** every organizer request checks event ownership. All input is validated with zod. JSON endpoints check the request origin.
- **What guests can see:** the guest page exposes only what the organizer published. Contacts, private notes, dietary details and budget are never sent to guests.
- **Uploads:** images are re-encoded (metadata stripped) and served only through the app.

## Project layout

```
src/app/(app)        organizer pages (dashboard, event tabs, seating editor)
src/app/(guest)      guest pages (/v/[token] invitation, /d/[token] open registration)
src/app/(print)      printable documents without the app shell
src/app/api          JSON/CSV/PDF endpoints, SSE streams, uploads, health check
src/components       UI (ui/ primitives, seating/ editor and renderer, guest/ pages)
src/lib/seating      plan model, geometry, pure editing operations, suggestion
src/server           data access, server actions, notifications, exports
drizzle/             SQL migrations
docker/              entrypoint and Caddy configuration
tests/, e2e/         unit, database and end-to-end tests
```

### How the seating plan is saved

- **The editor:** it works on one document (tables, seats, assignments, rules) with local undo history. Changes are saved automatically after a short pause.
- **Each save:** the client sends the full document together with the revision it was based on.
- **On the server**, in one transaction:
  - It re-derives seat positions from the table configuration.
  - It rejects ids that belong to another event.
  - It drops assignments of people who no longer attend, or who are seated twice, and reports them back.
  - It increments the revision.
- **Concurrent edits:** if another window saved first, the request is rejected with `409`. The editor then asks which version should win, so no change is lost silently.
- **One seat per person** is also enforced by a unique index in the database.
