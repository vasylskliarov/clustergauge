#!/bin/sh
# Exercise the actual ZIP on native Linux in a networkless container.
set -eu
cd "$(dirname "$0")/.."
host=${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}
case "$host" in unix://*) ;; *) echo "A local Docker socket is required" >&2; exit 1 ;; esac
local_docker() { docker --host "$host" "$@"; }
# Reuse the local CE image for its shell, unzip and wget. No JVM is started.
image=gridgain/community:8.9.39-openjdk17
arch=$(local_docker image inspect "$image" --format '{{.Architecture}}')
case "$arch" in arm64|amd64) ;; *) exit 1 ;; esac
version=$(cat VERSION)
file=clustergauge-$version-linux-$arch.zip
digest=$(awk -v file="$file" '$2 == file { print $1 }' "dist/$version/SHA256SUMS")
test -n "$digest"
id=$(local_docker create --network none --read-only --user 65534:65534 \
    --mount "type=bind,source=$PWD/dist/$version/$file,target=/tmp/preview.zip,readonly" \
    --tmpfs /work:rw,exec,nosuid,nodev,size=32m,uid=65534,gid=65534 \
    --cap-drop ALL --security-opt no-new-privileges --memory=128m --cpus=1 \
    -e VERSION="$version" -e DIGEST="$digest" --entrypoint sh "$image" -ec '
        test "$(id -u)" = 65534
        cd /work
        echo "$DIGEST  /tmp/preview.zip" | sha256sum -c -
        unzip -q /tmp/preview.zip
        test -x ./ClusterGauge
        test "$(./ClusterGauge -version)" = "ClusterGauge $VERSION"
        ./ClusterGauge -open=false >launch.txt 2>&1 &
        pid=$!
        trap "kill $pid 2>/dev/null || true" EXIT
        attempt=0
        until grep -q "^Open http://127[.]0[.]0[.]1:" launch.txt; do
            attempt=$((attempt+1))
            test "$attempt" -lt 50 || exit 1
            sleep 0.1
        done
        base=$(cut -d" " -f2 launch.txt | grep "^http://127[.]0[.]0[.]1:")
        wget -Y off -qO index.html "$base"
        grep -q ClusterGauge index.html
        wget -Y off -qO app.js "${base}app.js"
        grep -q "Compare snapshots" app.js
        wget -Y off -qO fleet.json "${base}api/fleet"
        grep -q "Atlas East" fleet.json
        grep -q "Boreal West" fleet.json
        wget -Y off -qO size.json "${base}api/profiles/west/caches/orders"
        grep -q "12430" size.json
        echo "PASS $(uname -sm) uid=$(id -u) demo startup, embedded UI, fleet and selected count"
    ')
trap 'local_docker rm -fv "$id" >/dev/null' EXIT
trap 'exit 1' INT TERM
local_docker start -a "$id"
test "$(local_docker inspect --format '{{.State.ExitCode}}' "$id")" = 0
