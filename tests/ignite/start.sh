#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
dest="$PWD/bin/ignite"
mkdir -p "$dest"
if [ ! -f "$dest/lib/ignite-rest-http-2.17.0.jar" ]; then
  mvn -B -q -gs "$PWD/tests/ignite/settings.xml" -s "$PWD/tests/ignite/settings.xml" \
    -Dmaven.repo.local="$dest/m2" -f tests/ignite/pom.xml \
    org.apache.maven.plugins:maven-dependency-plugin:3.8.1:copy-dependencies -DoutputDirectory="$dest/lib" >&2
fi
javac -proc:none -cp "$dest/lib/*" -d "$dest" tests/ignite/LocalNodes.java
exec java -Xms128m -Xmx512m -XX:ActiveProcessorCount=2 \
  --add-opens=java.base/java.nio=ALL-UNNAMED --add-opens=java.base/sun.nio.ch=ALL-UNNAMED \
  --add-opens=java.base/java.util=ALL-UNNAMED --add-opens=java.base/java.lang=ALL-UNNAMED \
  --add-opens=java.base/java.io=ALL-UNNAMED --add-opens=java.base/java.lang.invoke=ALL-UNNAMED \
  --add-opens=java.base/java.math=ALL-UNNAMED --add-opens=java.base/java.util.concurrent=ALL-UNNAMED \
  -Djava.net.preferIPv4Stack=true -cp "$dest/lib/*:$dest" LocalNodes
