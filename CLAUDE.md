# Nexus Command Center (NCC)

The suite's hub, in TypeScript. It shares one Supabase project with StudyDesk and LimeLog, has real users, and old versions stay installed from F-Droid.

- PRs go into `develop`. Merges, `main` and tags are the owner's call.
- Outside its own tables, NCC writes only StudyDesk's `subjects` and `grades`. Everything else from StudyDesk and LimeLog is read-only: skip rows with `deleted_at`, and keep working when a table is missing or a read fails. Reading another table of theirs needs the owner's OK first.
- `planned_sessions` and `timetable_entries` are plans, not study, and never feed the Life score. Course averages have to match StudyDesk's `src/lib/courseAverage.js`.
- Migrations only add columns and tables, ship RLS with every new table, and need the owner's OK before they're applied: put the SQL file in the PR.
- Android build: `cd android && ./gradlew-quiet assembleDebug`.
- Work is tracked in this repo's issues. File bugs and follow-ups as you find them and put `Closes #N` in the PR. Security, ops and business go in the private `Limekana/limecore`, never here.
