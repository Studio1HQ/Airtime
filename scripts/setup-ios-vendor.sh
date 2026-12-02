#!/usr/bin/env bash
# Builds the native inference runtimes into ios/Vendor/Frameworks.
#
#   scripts/setup-ios-vendor.sh
#
# Needs Xcode 27, CMake, wget and git. Takes 15 to 25 minutes on an M-series Mac.
# CMake's Xcode generator breaks on paths with spaces or parentheses, so the builds run
# through a symlink in a temporary directory.
set -euo pipefail

SHERPA_VERSION="v2.0.3"
LLAMA_VERSION="b12916"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENDOR="$ROOT/ios/Vendor"
SOURCES="$ROOT/vendor"
FRAMEWORKS="$VENDOR/Frameworks"
LINKS="$(mktemp -d /tmp/airtime-vendor.XXXXXX)"
trap 'rm -rf "$LINKS"' EXIT

export DEVELOPER_DIR="${DEVELOPER_DIR:-$(xcode-select -p)}"
if [[ "$DEVELOPER_DIR" == *CommandLineTools* && -d /Applications/Xcode.app ]]; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
fi

mkdir -p "$SOURCES" "$FRAMEWORKS"

clone() { # repo tag dir
  [[ -d "$3/.git" ]] || git clone --quiet --depth 1 --branch "$2" "https://github.com/$1.git" "$3"
}

echo "==> sherpa-onnx $SHERPA_VERSION"
clone k2-fsa/sherpa-onnx "$SHERPA_VERSION" "$SOURCES/sherpa-onnx-src"
ln -sfn "$SOURCES/sherpa-onnx-src" "$LINKS/sherpa"
if [[ ! -d "$SOURCES/sherpa-onnx-src/build-ios-no-tts/sherpa-onnx.xcframework" ]]; then
  (cd "$LINKS/sherpa" && ./build-ios-no-tts.sh)
fi
rm -rf "$FRAMEWORKS/sherpa-onnx.xcframework" "$FRAMEWORKS/onnxruntime.xcframework"
cp -R "$SOURCES/sherpa-onnx-src/build-ios-no-tts/sherpa-onnx.xcframework" "$FRAMEWORKS/"
cp -RL "$SOURCES/sherpa-onnx-src/build-ios-no-tts/ios-onnxruntime/onnxruntime.xcframework" "$FRAMEWORKS/"

echo "==> llama.cpp $LLAMA_VERSION"
clone ggml-org/llama.cpp "$LLAMA_VERSION" "$SOURCES/llama.cpp-src"
ln -sfn "$SOURCES/llama.cpp-src" "$LINKS/llama"
if [[ ! -d "$SOURCES/llama.cpp-src/build-apple/llama.xcframework" ]]; then
  (cd "$LINKS/llama" && ./build-xcframework.sh ios-sim ios-device)
fi
rm -rf "$FRAMEWORKS/llama.xcframework"
cp -R "$SOURCES/llama.cpp-src/build-apple/llama.xcframework" "$FRAMEWORKS/"

echo "==> Done"
ls "$FRAMEWORKS"
