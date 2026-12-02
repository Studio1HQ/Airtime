// swift-tools-version: 6.0
import PackageDescription

// Native inference runtimes for Airtime, built from source by scripts/setup-ios-vendor.sh:
//   - sherpa-onnx v2.0.3 (static, with onnxruntime 1.28.2): speaker diarization and speech-to-text.
//     Its framework ships the `SherpaOnnxC` module for the C API.
//   - llama.cpp b12916: the LFM2.5 language model. The prebuilt release has no Simulator slice.
// The C++ standard library is linked by the Swift targets, which use C++ interoperability.
let package = Package(
  name: "AirtimeVendor",
  platforms: [.iOS(.v16)],
  products: [
    .library(name: "SherpaOnnxC", targets: ["SherpaOnnxC", "onnxruntime"]),
    .library(name: "Llama", targets: ["llama"]),
  ],
  targets: [
    .binaryTarget(name: "SherpaOnnxC", path: "Frameworks/sherpa-onnx.xcframework"),
    .binaryTarget(name: "onnxruntime", path: "Frameworks/onnxruntime.xcframework"),
    .binaryTarget(name: "llama", path: "Frameworks/llama.xcframework"),
  ]
)
