#!/bin/bash
# #5491: runs a bash script (stdin) in silinx/xc16:2.10 on the ISE machine, no network, its input files as a tar
# (the folder $1, unpacked in /work) and its outputs (/work/out) unpacked into $2. Waits while 2 jobs run there (its socat and tailscale services not counted).
# The ssh user and host are read from ~/.silinx/config.json, never printed.
eval "$(python3 -c "
import json,os;c=json.load(open(os.path.expanduser('~/.silinx/config.json')))['ssh']
print('U=%s H=%s P=%s'%(c.get('user',''),c['host'],c.get('port',22)))")"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=10 -p "$P" -i ~/.ssh/${XC16_SSH_KEY:-id_ed25519} "$U@$H")
script=$(base64 < /dev/stdin | tr -d '\n')
for i in $(seq 60); do n=$("${SSH[@]}" 'export PATH=$PATH:/usr/local/bin; docker ps --format {{.Image}} | grep -v -e socat -e tailscale | wc -l' 2>/dev/null | tr -d ' '); [ "${n:-9}" -le 1 ] && break; echo "waiting: $n jobs" >&2; sleep 30; done; [ "${n:-9}" -le 1 ] || { echo "the ISE machine is busy" >&2; exit 1; }
mkdir -p "$2"
tar -C "$1" -cf - . | "${SSH[@]}" "export PATH=\$PATH:/usr/local/bin; docker run --rm -i --pull=never --network none --cap-drop ALL --security-opt no-new-privileges silinx/xc16:2.10 bash -c 'mkdir -p /work/out && cd /work && tar --no-same-owner --no-same-permissions -xf - 2>/dev/null; echo $script | base64 -d > /tmp/run.sh && bash /tmp/run.sh > out/log.txt 2>&1; tar -C /work/out -cf - .'" | tar -C "$2" -xf -
