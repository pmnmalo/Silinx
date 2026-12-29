#!/bin/bash
# The Mac that runs part of CI's macOS unit parts (#11442): two virtual machines at once (Apple's limit), each a GitHub runner
# with the label ci-mac that takes one job and is then deleted and cloned again from the clean image. On the Mac, as its
# user, with no administrator's rights; everything is in ~/silinx-ci (SILINX_CI_DIR), Tart's app included:
#   mac.sh image            the image the machines are cloned from (ci-mac-image), made of the clean one (macos26-base)
#   mac.sh register <1|2>   that machine's runner registered on GitHub, once: the registration token on stdin
#   mac.sh install          the loop started now and at each login (launchd, the user's own agent)
#   mac.sh loop             the loop itself (what launchd runs)
#   mac.sh status           what runs, and the last lines of the loop's log
#   mac.sh stop             the loop stopped and its machines deleted; install starts it again
#   mac.sh remove           stop, then the image and the runners' configurations deleted
# No credential of GitHub's administration is on the Mac: a runner's own configuration only takes jobs. It is given to each
# clone, so the runners are not registered as ephemeral (GitHub forgets such a runner after its job, and registering it again
# takes an administrator's token): `run.sh --once` ends the runner after its job, and the machine goes with it.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
HERE=$(cd "$(dirname "$0")" && pwd)
CI=${SILINX_CI_DIR:-$HOME/silinx-ci}
export TART_HOME=$CI/vms
TART=${SILINX_CI_TART:-$CI/tart.app/Contents/MacOS/tart}
REPO=https://github.com/pmnmalo/Silinx
BASE=macos26-base IMAGE=ci-mac-image
CPUS=5 MEMORY=6144               # each machine's (the Mac has 12 processors and 16 GB, #11442's measurements)
LABEL=pt.silinx.ci-mac
PLIST=$HOME/Library/LaunchAgents/$LABEL.plist
LOG=$CI/loop.log
WAIT=${SILINX_CI_WAIT:-30}       # seconds before trying again after a machine that failed, doubled each time (10 minutes at most)

say() { echo "$(date '+%F %T') $*"; }
# a machine stopped and deleted, whether it runs, is stopped or is not there
drop() { "$TART" stop --timeout 5 "$1" > /dev/null 2>&1 || true; "$TART" delete "$1" > /dev/null 2>&1 || true; }
# a machine started with no window, no sound and no clipboard of the Mac's; the Mac kept awake while it runs
start() { caffeinate -is "$TART" run --no-graphics --no-audio --no-clipboard "$1" < /dev/null > /dev/null 2>&1 & }
answers() {   # until the machine answers, three minutes at most
  for _ in $(seq 90); do "$TART" exec "$1" true > /dev/null 2>&1 && return; sleep 2; done
  return 1
}
send() { "$TART" exec -i "$1" sudo sh -c 'mkdir -p /usr/local/silinx-ci && cat > "/usr/local/silinx-ci/$0"' "$2" < "$HERE/$2"; }

image() {
  drop "$IMAGE-new"
  "$TART" clone "$BASE" "$IMAGE-new"
  "$TART" set "$IMAGE-new" --cpu "$CPUS" --memory "$MEMORY"
  start "$IMAGE-new"
  answers "$IMAGE-new" || { drop "$IMAGE-new"; echo "the machine does not answer" >&2; exit 1; }
  send "$IMAGE-new" guest.sh; send "$IMAGE-new" job-started.sh
  "$TART" exec "$IMAGE-new" sudo bash /usr/local/silinx-ci/guest.sh image || { drop "$IMAGE-new"; exit 1; }
  "$TART" stop "$IMAGE-new"
  "$TART" delete "$IMAGE" > /dev/null 2>&1 || true
  "$TART" rename "$IMAGE-new" "$IMAGE"
  echo "$IMAGE ready"
}

# GitHub's runner configured in a machine of its own, thrown away, so that nothing of it is installed on the Mac
register() {
  local n=$1 vm=ci-mac-register token; [[ $n =~ ^[12]$ ]] || { echo "the machine's number, 1 or 2" >&2; exit 2; }
  read -r token
  [ -n "$token" ] || { echo "no registration token on stdin" >&2; exit 2; }
  drop $vm; "$TART" clone "$IMAGE" $vm; start $vm
  answers $vm || { drop $vm; exit 1; }
  # (the token through stdin, never on a command line of the Mac's)
  echo "$token" | "$TART" exec -i $vm sudo -u ci -H bash -c 'read -r t; cd ~/runner && ./config.sh --unattended --replace --disableupdate --url "$0" --token "$t" --name "$1" --no-default-labels --labels ci-mac' "$REPO" "ci-mac-$n" \
    || { drop $vm; exit 1; }
  mkdir -p "$CI/runners/$n"; chmod 700 "$CI/runners" "$CI/runners/$n"
  (umask 077; "$TART" exec $vm sudo -u ci -H sh -c 'tar -cf - -C ~/runner .runner .credentials .credentials_rsaparams' > "$CI/runners/$n/config.tar")
  drop $vm
  echo "ci-mac-$n registered"
}

# one machine's life: cloned, one job, deleted. Fails when the machine or its runner did not get as far as waiting for a job
once() {
  local vm=ci-mac-$1 at=$SECONDS code=0
  drop "$vm"
  "$TART" clone "$IMAGE" "$vm"
  start "$vm"
  if ! answers "$vm"; then say "$vm: does not answer"; drop "$vm"; return 1; fi
  say "$vm: waits for a job"
  "$TART" exec -i "$vm" sudo bash /usr/local/silinx-ci/guest.sh job < "$CI/runners/$1/config.tar" 2>&1 | grep -E --line-buffered 'Running job|completed with result|rror|no job|no network|no Internet|refused' | while read -r l; do say "$vm: $l"; done || code=${PIPESTATUS[0]}
  drop "$vm"
  say "$vm: deleted after $(((SECONDS - at) / 60)) min (exit $code)"
  return "$code"
}

slot() {
  local wait=$WAIT
  while :; do
    if once "$1"; then wait=$WAIT; else say "ci-mac-$1: again in $wait s"; sleep "$wait"; wait=$((wait * 2 > 600 ? 600 : wait * 2)); fi
  done
}

loop() {
  # (the log kept short: what is older than its last start and a megabyte goes)
  [ "$(stat -f %z "$LOG" 2> /dev/null || echo 0)" -lt 1000000 ] || : > "$LOG"
  trap 'trap - TERM INT; kill $(jobs -p) 2> /dev/null; for n in 1 2; do drop "ci-mac-$n"; done; say "the loop ends"; exit 0' TERM INT
  say "the loop starts"
  for n in 1 2; do [ -f "$CI/runners/$n/config.tar" ] && slot "$n" & done
  wait
}

install() {
  mkdir -p "$(dirname "$PLIST")"
  cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$HERE/mac.sh</string><string>loop</string></array>
  <key>EnvironmentVariables</key><dict><key>SILINX_CI_DIR</key><string>$CI</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ExitTimeOut</key><integer>60</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
XML
  launchctl bootout "gui/$(id -u)/$LABEL" 2> /dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST"
  echo "the loop runs, and starts at each login"
}

stop() {
  launchctl bootout "gui/$(id -u)/$LABEL" 2> /dev/null || true
  rm -f "$PLIST"
  for n in 1 2; do drop "ci-mac-$n"; done
  echo "the loop is stopped, its machines deleted"
}

case "${1:-}" in
  image|loop|install|stop) "$1" ;;
  register) register "${2:-}" ;;
  once) once "$2" ;;
  status) launchctl print "gui/$(id -u)/$LABEL" 2> /dev/null | grep -E '^\s+(state|pid) =' || echo "the loop is not installed"; "$TART" list; tail -n 20 "$LOG" 2> /dev/null || true ;;
  remove) stop; drop "$IMAGE"; rm -rf "$CI/runners"; echo "the image and the runners' configurations are deleted: remove ci-mac-1 and ci-mac-2 on GitHub too" ;;
  *) sed -n '2,13s/^# \{0,1\}//p' "$0" >&2; exit 2 ;;
esac
