# Install Family Screen on a Raspberry Pi

[Overview](../README.md) · [Household settings](configuration.md) · [Backups and updates](pi-maintenance.md)

Use this guide for a **new installation**. By the end, the Pi should open Home in full-screen Chromium after desktop login, with no accounts connected. For an existing kiosk, use [maintenance](pi-maintenance.md). For an older desktop database, start with [database recovery](pi-readiness.md#database-upgrade-and-recovery).

## 1. Prepare the desktop

Use a 64-bit Raspberry Pi with **Raspberry Pi OS (64-bit) with desktop**, a display, power, internet access and a keyboard for setup. Connect the touchscreen’s data cable as well as video and power if the panel requires it. In [Raspberry Pi Imager](https://www.raspberrypi.com/software/), set up the desktop user, network and timezone. Boot the desktop and check that touching each corner moves the pointer to the correct place.

Use **one Bash terminal on the Pi desktop** for the steps below. Run them as the user who will use the screen. Only package installation and system settings need `sudo`. Stop if a command fails.

```bash
dpkg --print-architecture
timedatectl
sudo apt update
sudo apt install git curl ca-certificates xz-utils chromium sqlite3 python3 build-essential nano
```

The architecture should be `arm64`. Correct the clock and timezone before connecting calendars or enabling rotation. The compiler and Python are for the native SQLite dependency if it needs to build locally.

## 2. Get the source and Node.js

Clone the project into your home directory.

```bash
git clone https://github.com/jaydlawrence/family-screen.git "$HOME/family-screen-src"
cd "$HOME/family-screen-src"
cat .nvmrc
```

Until the first stable [GitHub release](https://github.com/jaydlawrence/family-screen/releases), use the cloned `main` branch. Once a stable release is available, choose its exact tag. In the clone, replace `TAG` in `git switch --detach refs/tags/TAG` with that tag and run the command. Confirm `git rev-parse HEAD` matches the release commit before continuing. Stop if the switch fails or the commit differs. Read the installation guide and `.nvmrc` at the selected revision.

The project pins Node **24.23.0**. If that version and npm are already available, skip to the version check. Otherwise, this block installs the [official Linux ARM64 build](https://nodejs.org/en/download/archive/v24.23.0) for your user and checks the [published checksum](https://nodejs.org/dist/v24.23.0/SHASUMS256.txt). It stops if a destination already exists.

```bash
(
  set -e
  test "$(dpkg --print-architecture)" = arm64
  test "$(cat .nvmrc)" = 24.23.0
  name=node-v24.23.0-linux-arm64
  bin="$HOME/.local/bin"
  mkdir -p "$bin" "$HOME/.local/opt"
  for target in "$bin/node" "$bin/npm" "$HOME/.local/opt/$name"; do
    if [[ -e $target || -L $target ]]; then echo "Already exists: $target" >&2; exit 1; fi
  done
  temp=$(mktemp -d)
  trap 'rm -rf -- "$temp"' EXIT
  cd "$temp"
  curl -fSLO "https://nodejs.org/dist/v24.23.0/$name.tar.xz"
  echo "2887a787e600588c0bac69748f8544b5627aff1e6957634225e6f59940297d7b  $name.tar.xz" | sha256sum -c -
  tar -xJf "$name.tar.xz" -C "$HOME/.local/opt"
  ln -s "$HOME/.local/opt/$name/bin/node" "$bin/node"
  ln -s "$HOME/.local/opt/$name/bin/npm" "$bin/npm"
)
```

### Version check

The [user service](../deploy/family-screen.service) has its own search path. If using nvm, run `nvm install` and `nvm use` in the checkout, then link the selected binary with `mkdir -p "$HOME/.local/bin" && ln -s "$(command -v node)" "$HOME/.local/bin/node"` if that link is absent.

```bash
export PATH="$HOME/.local/bin:$PATH"
node --version
npm --version
env PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin" node --version
```

Both Node checks should print `v24.23.0`. Fix any mismatch before building.

## 3. Choose the paths

Keep private data separate from replaceable builds. These commands use the same XDG defaults as the service and launcher. If you customize XDG paths, use the same values in the terminal, desktop and systemd user session.

```bash
umask 077
source_checkout="$HOME/family-screen-src"
app="${XDG_DATA_HOME:-$HOME/.local/share}/family-screen"
config="${XDG_CONFIG_HOME:-$HOME/.config}/family-screen"
state="${XDG_STATE_HOME:-$HOME/.local/state}/family-screen"
units="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
db="$state/kiosk.db"
service=family-screen.service
mkdir -p "$app/releases" "$config/keys" "$state/photos" "$units"
chmod 700 "$app" "$config" "$state"
```

| Default directory | Contents |
| --- | --- |
| `~/.local/share/family-screen` | Versioned builds and the `current` link |
| `~/.config/family-screen` | Private `kiosk.env` and Google keys |
| `~/.local/state/family-screen` | SQLite database, photos and Chromium profile |

## 4. Build a release

Build on the Pi so the SQLite driver matches its architecture. This copies committed files only. A successful build leaves the checkout and any earlier release untouched.

```bash
revision=$(git -C "$source_checkout" rev-parse --verify 'HEAD^{commit}')
release="$app/releases/$revision"
(
  set -euo pipefail
  test -n "$revision"
  if [[ -e $release || -L $release ]]; then echo "Release already exists: $release" >&2; exit 1; fi
  staging=$(mktemp -d "$app/releases/.build.XXXXXX")
  trap 'rm -rf -- "$staging"' EXIT
  git -C "$source_checkout" archive "$revision" | tar -xf - -C "$staging"
  cd "$staging"
  npm ci
  npm run build
  test -s client/dist/index.html
  test -s server/dist/index.js
  cd "$app"
  mv -T --no-clobber -- "$staging" "$release"
  test ! -d "$staging"
)
```

Keep the whole release, including `node_modules` and `server/prisma/generated/client`. If you already built this revision successfully, reuse it and continue with the next step.

## 5. Create the private settings

The following block copies the [blank template](../server/.env.template), fills in the database and photo paths, and prints the settings file location. The app inherits the Pi’s timezone. Leave all integrations blank and rotation disabled for the first launch.

```bash
(
  set -e
  for target in "$db" "$app/current" "$units/$service"; do
    if [[ -e $target || -L $target ]]; then echo "Already exists: $target" >&2; exit 1; fi
  done
  python3 - "$release/server/.env.template" "$config/kiosk.env" "$db" "$state/photos" <<'PY'
from pathlib import Path
import sys
template, target, db, photos = map(Path, sys.argv[1:])
text = template.read_text().replace('DATABASE_URL="file:./dev.db"', f'DATABASE_URL="file:{db}"')
text = text.replace('PHOTOS_DIR=""', f'PHOTOS_DIR="{photos}"')
with target.open('x') as settings:
    settings.write(text)
print(target)
PY
)
```

If a settings file or database already exists, stop and inspect it. To resume a partial setup in a new terminal, repeat the version and path steps, then set `revision` and `release` using the first two lines of step 4 for the same commit. Never overwrite an existing installation to retry a step.

## 6. Initialize SQLite and start the service

Run this once. It checks that the new settings point to the intended database, applies migrations, installs the user service and starts the local API.

```bash
(
  set -e
  test "$(env -u DATABASE_URL node --env-file="$config/kiosk.env" --print 'process.env.DATABASE_URL')" = "file:$db"
  for target in "$db" "$app/current" "$units/$service"; do
    if [[ -e $target || -L $target ]]; then echo "Already exists: $target" >&2; exit 1; fi
  done
  cd "$release/server"
  export DATABASE_URL="file:$db"
  env -u RUST_LOG ../node_modules/.bin/prisma migrate deploy
  env -u RUST_LOG ../node_modules/.bin/prisma migrate status
  ln -sT "$release" "$app/current"
  install -m 644 "$release/deploy/$service" "$units/$service"
  systemctl --user daemon-reload
  systemctl --user start "$service"
)
```

### Check the service

```bash
systemctl --user status family-screen.service --no-pager
curl --noproxy '*' -fsS --retry 10 --retry-connrefused --retry-delay 1 http://127.0.0.1:3005/api/health
```

Look for **active (running)** and a JSON response containing `"status":"ok"`. Open [Home](http://127.0.0.1:3005/) in a browser on the Pi. Expect **Our Family**, an empty calendar and unconfigured feeds. If you later change `PORT`, use that port in the checks.

## 7. Launch the touchscreen

Close the test tab and run the launcher in the graphical session.

```bash
"$app/current/start-kiosk.sh"
```

The [launcher](../start-kiosk.sh) starts the service if needed, waits for the correct process and opens Chromium with its own profile. Try Calendar, swipe through a screen and change the theme in System Settings. Use **Alt+F4** to close the kiosk. The service keeps running.

## 8. Start at login

On the Raspberry Pi OS **labwc** desktop, follow the [Raspberry Pi kiosk guidance](https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/) to edit the session’s autostart file. Keep its existing entries.

```bash
labwc="${XDG_CONFIG_HOME:-$HOME/.config}/labwc"
mkdir -p "$labwc"
nano "$labwc/autostart"
```

Add this line **once** at the end of the file, including the trailing `&`. Save with **Ctrl+O**, **Enter**, then **Ctrl+X**.

```sh
"${XDG_DATA_HOME:-$HOME/.local/share}/family-screen/current/start-kiosk.sh" &
```

On another desktop, add the same launcher to that session’s startup applications instead. Only one launcher should run. The launcher starts the user service, so no separate service enablement is needed.

For unattended boot, run `sudo raspi-config` and configure boot to the desktop with desktop auto login. [Auto login gives anyone at the device access to the user account](https://www.raspberrypi.com/documentation/computers/configuration.html). Use it only on a trusted device. Restart the Pi and confirm Home opens and the theme persists.

Next, [set the household name and add integrations](configuration.md), then [verify the panel](pi-readiness.md#hardware-checklist) and [make a backup](pi-maintenance.md).

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Build fails while installing SQLite | Check `dpkg --print-architecture`, Node versions and the compiler packages in step 1. Build on the Pi from a clean release. |
| The service exits or the launcher times out | Read `journalctl --user -u family-screen.service -n 60 --no-pager`. Verify the service Node path, absolute database URL, migrations and free port. After fixing settings run `systemctl --user restart family-screen.service`. |
| Health works but Chromium stays closed | Run step 7 in a desktop terminal. Check `command -v chromium` or set `KIOSK_BROWSER` to the browser executable in the graphical session. |
| Home opens manually but not at boot | Check desktop login, the active compositor and the autostart entry. Run the launcher once by hand to see errors. |
| You need to stop the screen | Close Chromium, run `systemctl --user stop family-screen.service` and remove only the launcher line from autostart if you want it to stay off at login. |
