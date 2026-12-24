# Back up, update or restore a Pi kiosk

[First installation](pi-install.md) · [Household settings](configuration.md) · [Roll back](#roll-back)

Use these instructions for an installed kiosk. Keep the last working release until the replacement passes the [hardware checklist](pi-readiness.md#hardware-checklist). A database restore cannot undo changes already sent to Trello.

## Session setup

Use one Bash terminal as the kiosk user. Stop on any failure. Run the [version check](pi-install.md#version-check) and [path setup](pi-install.md#3-choose-the-paths) from the installation guide. If you previously restored to a different database, set `db` to its current absolute path. Verify it against the active configuration before continuing.

```bash
test "$(env -u DATABASE_URL node --env-file="$config/kiosk.env" --print 'process.env.DATABASE_URL')" = "file:$db"
test -f "$db"
```

Load these functions for database checks and release switching. Run `activate_release` only while the service is stopped.

```bash
check_db() (
  set -e
  test "$(sqlite3 -readonly "$1" 'PRAGMA integrity_check;')" = ok
  foreign_keys=$(sqlite3 -readonly "$1" 'PRAGMA foreign_key_check;')
  test -z "$foreign_keys"
)

prisma_for() (
  set -e
  cd "$1/server"
  export DATABASE_URL="file:$2"
  shift 2
  env -u RUST_LOG ../node_modules/.bin/prisma "$@"
)

activate_release() (
  set -e
  target=$1
  if [[ ! -r "$target/client/dist/index.html" || ! -r "$target/server/dist/index.js" ]]; then
    echo 'The target release is missing its build.' >&2
    return 1
  fi
  switch=$(mktemp -d "$app/.switch.XXXXXX")
  trap 'rm -rf -- "$switch"' EXIT
  ln -s -- "$target" "$switch/current"
  install -m 644 "$target/deploy/family-screen.service" "$units/$service"
  mv -Tf -- "$switch/current" "$app/current"
  systemctl --user daemon-reload
)
```

## Back up

If upgrading a version with a bundled household schedule, first transfer the header and schedule to the [private settings](configuration.md#optional-daily-chore-rotation). Keep rotation off during the upgrade. Take a new snapshot if you change the settings after backup.

Close Chromium and stop any other database writers. Replace `backup_root` with a private directory on a mounted backup disk. The following block stops the service, takes a consistent SQLite backup, checks it and saves the release path and settings. Treat the snapshot as sensitive.

```bash
backup_root="/absolute/path/to/private/backup-directory"
snapshot=$(
  set -e
  test -d "$backup_root"
  systemctl --user stop "$service" >&2
  test "$(env -u DATABASE_URL node --env-file="$config/kiosk.env" --print 'process.env.DATABASE_URL')" = "file:$db"
  test -f "$db"
  previous_release=$(readlink -f -- "$app/current")
  test -r "$previous_release/server/dist/index.js"
  backup_dir=$(mktemp -d "$backup_root/family-screen.XXXXXX")
  cd "$backup_dir"
  sqlite3 -readonly "$db" '.backup database.db'
  check_db "$backup_dir/database.db"
  printf '%s\n' "$previous_release" > release-path
  install -m 600 "$config/kiosk.env" kiosk.env
  printf '%s\n' "$backup_dir"
)
printf '%s\n' "$snapshot"
```

Back up the Google key and photos separately and include the Chromium profile if its saved preferences need to survive disk loss. Keep those copies private. Restore those files to their paths in the private configuration and preserve their permissions.

Record the printed directory. The snapshot stores the previous release **path**. Keep that release and a copy of its source on separate storage for disk recovery. For a backup without an update, run `systemctl --user start "$service"` and relaunch `"$app/current/start-kiosk.sh"`.

## Prepare an update

Use a clean checkout. Review the incoming changes, then advance to your chosen revision. A checkout based on replaced history needs a fresh clone. Do not merge the old history into the new branch.

```bash
git -C "$source_checkout" fetch origin
git -C "$source_checkout" log --oneline HEAD..origin/main
```

Choose the source revision before building. The tip of `main` may be ahead of the last tested release.

- **Until the first stable release**, run `git -C "$source_checkout" merge --ff-only origin/main` on a clean `main` branch.
- **For a stable release**, find its exact tag and commit on [GitHub Releases](https://github.com/jaydlawrence/family-screen/releases). Replace `TAG` in `git -C "$source_checkout" switch --detach refs/tags/TAG` with that tag and run the command. Check that `git -C "$source_checkout" rev-parse HEAD` matches the release commit. Review the changes through that commit and the release notes.

Stop if the update fails or the revision differs. Repeat [Build a release](pi-install.md#4-build-a-release) in this terminal. Confirm `release` points to the new directory. Leave the current release in place.

## Rehearse the migration

Rehearse on a new copy of the snapshot with all integrations blank. Compare the fixture or copied rows before and after. If a migration cannot be rehearsed, stop and diagnose it before touching the live database.

```bash
rehearsal=$(mktemp -d "$state/rehearsal.XXXXXX")
(
  set -e
  cd "$rehearsal"
  sqlite3 -readonly "$snapshot/database.db" '.backup rehearsal.db'
  prisma_for "$release" "$rehearsal/rehearsal.db" migrate deploy
  prisma_for "$release" "$rehearsal/rehearsal.db" migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
  check_db "$rehearsal/rehearsal.db"
  printf '%s\n' "$snapshot" > "$rehearsal/source-snapshot"
  printf '%s\n' "$release" > "$rehearsal/target-release"
)
```

In the same terminal, run the built application against the rehearsal file on a free local port. Use a clean release without a `server/.env`. Open [the rehearsal](http://127.0.0.1:3095/) on the Pi, check expected cached rows, stop with **Ctrl+C**, restart and verify them again. Stop the rehearsal before continuing.

```bash
(
  set -e
  test -f "$rehearsal/rehearsal.db"
  test ! -e "$release/server/.env"
  cd "$release/server"
  env -i PATH="$PATH" HOME="$HOME" PORT=3095 DATABASE_URL="file:$rehearsal/rehearsal.db" node dist/index.js
)
```

## Apply the update

After the rehearsal succeeds, apply the same migration to the stopped household database and switch the release. The check compares the active configuration, release and logical SQLite contents with the rehearsed snapshot. [SQLite content hashing](https://sqlite.org/cli.html#cryptographic_hashes_of_database_content) describes how the comparison includes schema and rows. If any changed, take a new backup and rehearse again before upgrading.

```bash
(
  set -e
  systemctl --user stop "$service"
  test -f "$snapshot/database.db"
  test -s "$snapshot/release-path"
  test -s "$snapshot/kiosk.env"
  test "$(cat "$rehearsal/source-snapshot")" = "$snapshot"
  test "$(cat "$rehearsal/target-release")" = "$release"
  test "$(readlink -f -- "$app/current")" = "$(cat "$snapshot/release-path")"
  cmp -s -- "$config/kiosk.env" "$snapshot/kiosk.env"
  live_hash=$(sqlite3 -readonly "$db" '.sha3sum --schema')
  backup_hash=$(sqlite3 -readonly "$snapshot/database.db" '.sha3sum --schema')
  if [[ -z $live_hash || $live_hash != "$backup_hash" ]]; then
    echo 'The database changed after backup. Take a new snapshot and rehearse again.' >&2
    exit 1
  fi
  test "$(env -u DATABASE_URL node --env-file="$config/kiosk.env" --print 'process.env.DATABASE_URL')" = "file:$db"
  prisma_for "$release" "$db" migrate deploy
  prisma_for "$release" "$db" migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
  check_db "$db"
  activate_release "$release"
  systemctl --user start "$service"
)
```

Rerun the [service checks](pi-install.md#check-the-service) and verify the expected board/calendar data from the kiosk. Keep the snapshot and previous release until the new version is verified.

## Roll back

Stop the service and all other SQLite writers. Use the snapshot taken before the update. In a new terminal, repeat [session setup](#session-setup) and set `snapshot` to the chosen backup directory. Restoring a snapshot returns SQLite to that point in time. Review any subsequent household changes and provider actions separately. Keep the upgraded database for recovery.

```bash
systemctl --user stop "$service"
previous=$(cat "$snapshot/release-path")
restore_dir=$(mktemp -d "$state/restore.XXXXXX")
restored_db="$restore_dir/kiosk.db"
restore_env="$restore_dir/kiosk.env"
(
  set -e
  test -f "$snapshot/database.db"
  test -s "$snapshot/kiosk.env"
  test -x "$previous/node_modules/.bin/prisma"
  cd "$restore_dir"
  sqlite3 -readonly "$snapshot/database.db" '.backup kiosk.db'
  check_db "$restored_db"
  prisma_for "$previous" "$restored_db" migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
  install -m 600 "$snapshot/kiosk.env" "$restore_env"
)
```

Verify the expected rows in the restored copy. Run `printf 'file:%s\n' "$restored_db"` to print the literal URL. Use `nano "$restore_env"` to set `DATABASE_URL` in the staged file to that URL. Check whether the saved Trello settings could trigger writes before restarting. The final block validates the restored database and the staged URL before replacing the active configuration. It saves the pre-rollback configuration and release path in the restore directory. For future maintenance, use the restored path as `db`.

```bash
(
  set -e
  systemctl --user stop "$service"
  test "$(env -u DATABASE_URL node --env-file="$restore_env" --print 'process.env.DATABASE_URL')" = "file:$restored_db"
  test -f "$restored_db"
  check_db "$restored_db"
  prisma_for "$previous" "$restored_db" migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
  if [ ! -e "$restore_dir/kiosk.env.before" ]; then
    readlink -f -- "$app/current" > "$restore_dir/release-path.before"
    install -m 600 "$config/kiosk.env" "$restore_dir/kiosk.env.before"
  fi
  staged_config=$(mktemp "$config/.kiosk.env.XXXXXX")
  trap 'rm -f -- "$staged_config"' EXIT
  install -m 600 "$restore_env" "$staged_config"
  activate_release "$previous"
  mv -Tf -- "$staged_config" "$config/kiosk.env"
  systemctl --user start "$service"
)
restore_status=$?
if (( restore_status == 0 )); then
  db="$restored_db"
fi
```

If the switch fails midway, use the saved paths to verify that the active release and configuration agree before relaunching. Verify health, logs and restored application data before retiring any release or database. To recover to an older desktop build that predates the kiosk service, follow the [desktop database recovery procedure](pi-readiness.md#database-upgrade-and-recovery).
