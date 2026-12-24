#!/usr/bin/env bash
set -euo pipefail

if [[ -z ${WAYLAND_DISPLAY:-} && -z ${DISPLAY:-} ]]; then
  echo 'Start the kiosk from its graphical session.' >&2
  exit 1
fi

export PATH="$HOME/.local/bin:$PATH"
config="${XDG_CONFIG_HOME:-$HOME/.config}/family-screen/kiosk.env"
profile="${XDG_STATE_HOME:-$HOME/.local/state}/family-screen/chromium"
port=$(env -u PORT node --env-file="$config" --print 'process.env.PORT || "3005"')
if [[ ! $port =~ ^[0-9]{1,5}$ ]] || (( 10#$port < 1 || 10#$port > 65535 )); then
  echo 'Set PORT to an integer from 1 to 65535 in kiosk.env.' >&2
  exit 1
fi
url="http://127.0.0.1:$((10#$port))"

browser="${KIOSK_BROWSER:-}"
if [[ -z $browser ]]; then
  for candidate in chromium chromium-browser google-chrome; do
    if browser=$(command -v "$candidate"); then break; fi
  done
fi
if [[ -z $browser ]] || ! command -v "$browser" >/dev/null; then
  echo 'Install Chromium or set KIOSK_BROWSER to its executable.' >&2
  exit 1
fi

service=family-screen.service

wait_for_kiosk() {
  local attempt invocation
  for ((attempt = 0; attempt < 60; attempt++)); do
    if invocation=$(systemctl --user show --property=InvocationID --value "$service") &&
       [[ $invocation =~ ^[a-f0-9]{32}$ ]] &&
       curl --noproxy '*' --fail --silent --head --max-time 1 "$url/api/health" |
         tr -d '\r' | grep -Fxi -- "X-Family-Screen-Instance: $invocation" >/dev/null &&
       curl --noproxy '*' --fail --silent --head --max-time 1 "$url/" >/dev/null; then
      return
    fi
    sleep 1
  done
  echo 'The kiosk did not become ready. Check journalctl --user -u family-screen.service.' >&2
  return 1
}

umask 077
mkdir -p -- "$profile"
systemctl --user start "$service"
trap 'exit 0' INT TERM
while true; do
  wait_for_kiosk
  if "$browser" --kiosk --no-first-run --disable-pinch --overscroll-history-navigation=0 \
    --noerrdialogs --user-data-dir="$profile" "$url"; then
    exit 0
  fi
  sleep 2
done
