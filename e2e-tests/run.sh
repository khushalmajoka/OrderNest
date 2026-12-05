#!/bin/sh
# Runs the browser tests on this computer, against a throwaway setup (see Environment.java).
# Needs: Docker running, Java 21, Node, Google Chrome.
set -e
cd "$(dirname "$0")"
ROOT="$(cd .. && pwd)"

echo "1/3 Building the Java server..."
(cd "$ROOT/server-java" && JWT_SECRET=build-only ./mvnw -B -ntp -q package -DskipTests)

echo "2/3 Building the website for the test server..."
(cd "$ROOT/client" && [ -d node_modules ] || npm ci)
(cd "$ROOT/client" && REACT_APP_BASE_URL=http://127.0.0.1:5201 BUILD_PATH="$ROOT/e2e-tests/target/web" CI=false npx react-scripts build >/dev/null)

echo "3/3 Running the browser tests..."
./mvnw -B -ntp test "$@"
