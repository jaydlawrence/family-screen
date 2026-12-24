# Raspberry Pi readiness

[Install the kiosk](pi-install.md) · [Connect services](configuration.md) · [Maintain an installation](pi-maintenance.md)

The next milestone is commissioning a physical Pi and touchscreen. Desktop checks use disposable databases and synthetic providers. Record hardware results without household records, credentials or identifying screenshots.

## Ordered implementation milestones

| Milestone | Status | Evidence and limits |
| --- | --- | --- |
| 1. Desktop baseline | Complete | Node 24 clean install, both workspace builds, client lint and Chromium startup verified. |
| 2. Database parity and recovery | Complete on fixtures | Fresh, original and partially upgraded SQLite cases have recovery procedures. Back up and rehearse each actual upgrade. |
| 3. Sync reliability | Complete on fixtures | Tests cover incomplete reads, interrupted writes, local-day rotation and calendar overlaps. Live accounts still need device checks. |
| 4. Package the local kiosk | Complete on desktop | Built UI and API share one loopback origin. The launcher waits for the current user service and keeps the Chromium profile across sessions. |
| 5. Commission the Pi and household feeds | Open | Run the checklist below on the intended hardware. |

## Hardware checklist

- [ ] Record Pi model, RAM, OS release, CPU architecture, browser, compositor, panel resolution, orientation and touch connection. Confirm the device timezone.
- [ ] Install on the Pi and verify SQLite migrations, API health and the empty screen before adding credentials.
- [ ] Cold boot to Home without a keyboard. Record time to first usable screen. Check text size, touch alignment at each edge, swipe scrolling and card dragging.
- [ ] Connect Calendar first. Check a week boundary and a multi-day event. Then verify weather, meal plan, balances and a test photo. Let the slideshow start automatically and dismiss it by touch.
- [ ] On disposable Trello boards, test card edits and completion. Enable rotation only on the disposable chores board and run overnight across local midnight. Confirm one reset and the expected assignments.
- [ ] Disconnect Wi-Fi. Check cached events, stale indicators and missing live feeds. Reconnect and check recovery. Restart the browser and reboot the Pi to verify the theme and slideshow preferences persist.
- [ ] Rehearse backup and restoration on a copy. Record timings, problems, recovery steps and remaining limitations.

## Sync and recovery notes

A failed provider read can leave cached data on screen. System Settings shows the last full success and failure for Calendar and Trello. A board that changes locally during a refresh can wait for the next sync. Confirmed moves to unconfigured boards retain recovery rows under the new owner. Missing lists without a confirmed archive can remain cached.

Rotation records the local day and remaining writes in SQLite. A confirmed rate-limit rejection allows a retry. An uncertain result pauses until it can be reconciled or a new day begins. Inspect the board and its rotation references before intervening. See [rotation settings](configuration.md#optional-daily-chore-rotation).

## Database upgrade and recovery

The Calendar identity migration preserves existing events and rebuilds their key from the calendar and provider event ID. It assigns random display IDs to existing rows, and sync keeps each display ID for the life of its row. Back up an existing database before applying it. To roll back to an older server with a global event key, restore the pre-migration backup. A migrated database can hold events with matching provider IDs across calendars.

For an empty database or one that still has the schema from the original migration, run `../node_modules/.bin/prisma migrate deploy` from `server/`. Keep the original migration unchanged. The parity migration adds `Task.completed` with a false default and creates `SystemConfig`. Deploy then applies the Calendar identity migration.

If Prisma reports a generic schema engine error with `RUST_LOG` set, unset it in this terminal and retry on the rehearsal copy.

Some older installations already have both additions with only the original migration recorded. Stop the backend and any other writers first. Use a built checkout with its dependencies installed. Run the following in a separate Bash terminal from `server/`, replacing the example path with the actual SQLite file. The backup and rehearsal happen in a new private directory. Keep the backup until the upgraded installation has been verified.

```sh
set -e
source_db=/absolute/path/to/dev.db
test -f "$source_db"
recovery_dir=$(mktemp -d)
(
  cd "$recovery_dir"
  sqlite3 -readonly "$source_db" '.backup original.db'
  test "$(sqlite3 -readonly original.db 'PRAGMA integrity_check;')" = ok
  foreign_key_errors=$(sqlite3 -readonly original.db 'PRAGMA foreign_key_check;')
  test -z "$foreign_key_errors"
  sqlite3 -readonly original.db '.backup rehearsal.db'
)
export DATABASE_URL="file:$recovery_dir/rehearsal.db"
```

For a database that already has both additions, confirm that the ledger contains exactly one row and that it is a finished, non-rolled-back `20260516194034_init_v2` with the original migration checksum. Compare the output of these commands:

```sh
sqlite3 -readonly "$recovery_dir/rehearsal.db" 'SELECT migration_name, finished_at IS NOT NULL, rolled_back_at IS NULL, checksum FROM _prisma_migrations;'
sha256sum prisma/migrations/20260516194034_init_v2/migration.sql
cp ../docs/parity.prisma "$recovery_dir/parity.prisma"
../node_modules/.bin/prisma migrate diff --from-config-datasource --to-schema "$recovery_dir/parity.prisma" --exit-code
```

Continue only if the two ledger flags are `1`, the checksum matches, and the diff reports no differences with exit code 0. A partially updated schema or unexpected ledger needs investigation before proceeding.

```sh
../node_modules/.bin/prisma migrate resolve --applied 20261205120000_database_parity
../node_modules/.bin/prisma migrate deploy
../node_modules/.bin/prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
```

For an original-schema database, skip the parity comparison and resolve steps. Run deploy and the final schema comparison in the rehearsal instead. Compare application data before and after, allowing for the newly added default column and the removal of surrounding whitespace from legacy calendar IDs, and verify persistence after restarting the API on the rehearsal database with external credentials blank. Once the rehearsal passes, repeat its migration steps against the original file with writers still stopped and `DATABASE_URL="file:$source_db"`. Use the same schema and ledger checks before resolving against the original. Never seed an upgrade or restore.

To roll back, stop writers and restore the backup to a **new** file from the recovery directory with `test ! -e restored.db && sqlite3 -readonly original.db '.backup restored.db'`. Verify integrity, foreign keys, and the restored application data. Start the matching previous app revision using that file. If the previous runtime predates `DATABASE_URL` support, place the restored file at `server/dev.db` in a separate checkout of that revision. Retain the upgraded database until recovery has been verified.
