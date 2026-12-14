#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
host=${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}
case "$host" in unix://*) ;; *) echo "A local Docker socket is required" >&2; exit 1 ;; esac
local_docker() { docker --host "$host" "$@"; }
image=gridgain/community:8.9.39-openjdk17
arch=$(local_docker image inspect "$image" --format '{{.Architecture}}')
case "$arch" in arm64|amd64) ;; *) exit 1 ;; esac
mkdir -p bin
CGO_ENABLED=0 GOARCH="$arch" GOOS=linux go test -c -trimpath -o bin/secure-test .
id=$(local_docker create --network none --cpus=2 --memory=2g --cap-drop ALL \
    --security-opt no-new-privileges --tmpfs /work:rw,nosuid,nodev,size=512m,uid=10000,gid=10000 \
    -e CLUSTERGAUGE_CE_TLS=8.9.39 --entrypoint sh "$image" -ec '
    unzip -p libs/ignite-core-8.9.39.jar ignite.properties | grep -q "product=gridgain-community"
    javac -proc:none -cp "libs/*" -d /work /tmp/SecureNode.java
    exec /tmp/secure-test -test.v -test.run "^TestSecureCE$"')
trap 'local_docker rm -fv "$id" >/dev/null' EXIT
trap 'exit 1' INT TERM
local_docker cp tests/gridgain/SecureNode.java "$id:/tmp/SecureNode.java"
local_docker cp bin/secure-test "$id:/tmp/secure-test"
local_docker start -a "$id"
test "$(local_docker inspect --format '{{.State.ExitCode}}' "$id")" = 0
