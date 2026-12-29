#!/bin/bash
# What runs inside a virtual machine of the Mac's CI (#11442), as root, sent by mac.sh:
#   guest.sh image   → once, in the image every machine is cloned from: the jobs' user, GitHub's runner, the hook
#   guest.sh close   → in each clone: the network's rules, the image's administrator disabled; fails when they do not hold
#   guest.sh job     → close, then takes the runner's configuration from stdin (a tar), runs one job
# The jobs' user is a standard one: no administrator's group, no sudo, no password (nobody logs in with it), so that a job can
# change neither the hook nor the network's rules. The network: the Internet, and nothing of the network the Mac is on (nor
# the Mac itself, but for its DNS): pf's rules here, since Tart's own isolation (Softnet) needs an administrator on the Mac.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
# pinned: {"kind": "tag", "name": "GitHub's Actions runner (the Mac's CI)", "repo": "actions/runner", "match": "^RUNNER=(?<version>[0-9.]+) +RUNNER_TAG=(?<tag>v[0-9.]+)$", "update": "the version, its tag and the SHA-256 of its osx-arm64 archive (the release's notes) here, then scripts/ci-mac/mac.sh image on the Mac; GitHub gives no job to a runner a month behind, and CI then runs on GitHub's Macs"}
RUNNER=2.339.1 RUNNER_TAG=v2.339.1
RUNNER_SHA=7858ee3f0b31047857e4d2a5ab1858ac57dc585152033cc3c806434376826962
OWN=/usr/local/silinx-ci        # root's: the hook, the network's rules, the mark of a job begun
JOBS=ci                         # the jobs' user
HOMEDIR=/Users/$JOBS
DIR=$HOMEDIR/runner

image() {
  dscl . -create "/Users/$JOBS"
  dscl . -create "/Users/$JOBS" UserShell /bin/bash
  dscl . -create "/Users/$JOBS" RealName "$JOBS"
  dscl . -create "/Users/$JOBS" UniqueID 550
  dscl . -create "/Users/$JOBS" PrimaryGroupID 20
  dscl . -create "/Users/$JOBS" NFSHomeDirectory "$HOMEDIR"
  mkdir -p "$DIR" "$OWN"
  local tgz=/tmp/runner.tgz
  curl -fsSL -o "$tgz" "https://github.com/actions/runner/releases/download/$RUNNER_TAG/actions-runner-osx-arm64-$RUNNER.tar.gz"
  echo "$RUNNER_SHA  $tgz" | shasum -a 256 -c -
  tar -xzf "$tgz" -C "$DIR"; rm "$tgz"
  printf 'ACTIONS_RUNNER_HOOK_JOB_STARTED=%s/job-started.sh\nLANG=en_US.UTF-8\n' "$OWN" > "$DIR/.env"
  echo /opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin > "$DIR/.path"
  chown -R "$JOBS:staff" "$HOMEDIR"
  chown -R root:wheel "$OWN"; chmod 755 "$OWN" "$OWN/job-started.sh"
  # the mark of a job begun here, which the hook writes and reads: the jobs' user adds to it and can neither empty it, delete it
  # nor take its flag off (append-only, the system's flag: root's alone)
  : > "$OWN/jobs"; chmod 622 "$OWN/jobs"; chflags sappnd "$OWN/jobs"
  sync
}

# the network's rules, for the gateway $1 (the Mac's end of the machine's network). Not only the home network's: whatever the Mac
# may reach for the machine, a Tailscale network of its user's too (100.64.0.0/10, and its IPv6 with all of IPv6)
rules() {
  cat <<PF
set skip on lo0
table <private> const { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/3 }
block drop out quick inet6 all
pass out quick inet proto udp from any port 68 to any port 67
pass out quick inet proto { tcp, udp } to $1 port 53
block drop out quick inet to <private>
pass out inet all
block drop in all
PF
}

close() {
  local gw; gw=$(route -n get default | awk '/gateway/ { print $2 }')
  [ -n "$gw" ] || { echo "no network" >&2; exit 3; }
  rules "$gw" > "$OWN/pf.conf"
  pfctl -q -E -f "$OWN/pf.conf" 2> /dev/null || { echo "the network's rules were refused" >&2; exit 3; }
  # (each with no stdin: it holds the runner's configuration, read below)
  # the rules as pf holds them, the first of them the whole of IPv6
  local held; held=$(pfctl -sr 2> /dev/null; pfctl -t private -T show 2> /dev/null)
  grep -q '^block drop out quick inet6 all' <<< "$held" && grep -q '^block drop out quick inet from any to <private>' <<< "$held" && grep -q '100\.64\.0\.0/10' <<< "$held" \
    || { echo "the network's rules are not in force" >&2; exit 3; }
  # closed, seen from the jobs' user: the Mac does not answer, the Internet does
  if sudo -u "$JOBS" nc -z -G 3 "$gw" 22 < /dev/null 2> /dev/null; then echo "the Mac can be reached from the machine: no job" >&2; exit 3; fi
  sudo -u "$JOBS" curl -fsS -o /dev/null --max-time 20 https://api.github.com/zen < /dev/null || { echo "no Internet" >&2; exit 3; }
  # the image's own administrator has a password everybody knows: disabled (it is logged in already, no more needed)
  pwpolicy -u admin -disableuser < /dev/null > /dev/null
  if sudo -u "$JOBS" sudo -n true < /dev/null 2> /dev/null; then echo "the jobs' user has sudo: no job" >&2; exit 3; fi
  [ "$(stat -f '%Su %Sf %z' "$OWN/jobs" 2> /dev/null)" = 'root sappnd 0' ] || { echo "the mark of a job begun is not there, or not empty: no job" >&2; exit 3; }
}

job() {
  close
  tar -xf - -C "$DIR" .runner .credentials .credentials_rsaparams
  chown "$JOBS:staff" "$DIR/.runner" "$DIR/.credentials" "$DIR/.credentials_rsaparams"
  chmod 600 "$DIR/.credentials" "$DIR/.credentials_rsaparams"
  cd "$DIR"
  exec sudo -u "$JOBS" -H env -i HOME="$HOMEDIR" USER="$JOBS" LOGNAME="$JOBS" SHELL=/bin/bash LANG=en_US.UTF-8 \
    PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin ./run.sh --once
}

case "${1:-}" in
  image) image ;;
  close) close ;;
  job) job ;;
  rules) rules "$2" ;;
  *) echo "usage: guest.sh image | close | job | rules <gateway>" >&2; exit 2 ;;
esac
