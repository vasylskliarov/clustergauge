#!/bin/sh
# Only use an explicitly local Docker daemon, with no external container network.
set -eu
cd "$(dirname "$0")/../.."
host=${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}
case "$host" in unix://*) ;; *) echo "A local Docker socket is required" >&2; exit 1 ;; esac
local_docker() { docker --host "$host" "$@"; }
image=gridgain/community:8.9.39-openjdk17
arch=$(local_docker image inspect "$image" --format '{{.Architecture}}')
case "$arch" in arm64|amd64) ;; *) exit 1 ;; esac
mkdir -p bin
CGO_ENABLED=0 GOARCH="$arch" GOOS=linux go test -c -trimpath -o bin/ce-test .
id=
cleanup() {
    if [ -n "$id" ]; then local_docker rm -fv "$id" >/dev/null; fi
}
trap cleanup EXIT
trap 'exit 1' INT TERM
check_fixture() {
    caches=$1
    shift
    id=$(local_docker create --network none --cpus=2 --memory=2g \
        -e IGNITE_UPDATE_NOTIFIER=false "$@" "$image")
    local_docker cp tests/gridgain/Reference.java "$id:/tmp/Reference.java"
    local_docker cp bin/ce-test "$id:/tmp/ce-test"
    if [ "$caches" = yes ]; then local_docker cp tests/gridgain/caches.xml "$id:/tmp/caches.xml"; fi
    local_docker start "$id" >/dev/null
    attempt=0
    until local_docker logs "$id" 2>&1 | grep -q 'Topology snapshot'; do
        attempt=$((attempt+1))
        if [ "$attempt" -ge 75 ] || [ "$(local_docker inspect --format '{{.State.Running}}' "$id")" != true ]; then
            echo "Disposable CE node did not start" >&2
            local_docker logs "$id" 2>&1 | grep -Ei 'error|exception' | cut -c1-180 | tail -6
            exit 1
        fi
        sleep 1
    done
    local_docker exec "$id" sh -c 'unzip -p libs/ignite-core-8.9.39.jar ignite.properties | grep -q "product=gridgain-community"'
    reference=$(local_docker exec "$id" java --add-opens=java.base/java.nio=ALL-UNNAMED \
        --add-opens=java.base/sun.nio.ch=ALL-UNNAMED --add-opens=java.base/java.lang=ALL-UNNAMED \
        --add-opens=java.base/java.util=ALL-UNNAMED -cp 'libs/*' /tmp/Reference.java)
    echo "$reference"
    if [ "$caches" = yes ]; then
        echo "$reference" | grep -Fq 'visible=[orders, products]'
        echo "$reference" | grep -Fq 'orders primary=0'
        echo "$reference" | grep -Fq 'status=200'
    else
        echo "$reference" | grep -Fq 'visible=[]'
        echo "$reference" | grep -Fq 'no listener'
    fi
    echo "$reference" | grep -Fq 'state=ACTIVE'
    node=$(echo "$reference" | sed -n 's/.* node=\([a-f0-9-]*\) client=.*/\1/p')
    test -n "$node"
    local_docker exec -e CLUSTERGAUGE_CE_FIXTURE=8.9.39 -e CLUSTERGAUGE_CE_CACHES="$caches" \
        -e CLUSTERGAUGE_REFERENCE_NODE="$node" "$id" /tmp/ce-test -test.v -test.run '^TestDisposableCE'
    cleanup
    id=
}

check_fixture no

check_fixture yes -e CONFIG_URI=/tmp/caches.xml -e OPTION_LIBS=ignite-rest-http
