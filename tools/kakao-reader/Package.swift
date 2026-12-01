// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "kakao-reader",
    platforms: [.macOS(.v12)],
    targets: [
        .executableTarget(name: "kakao-reader", path: "Sources/kakao-reader")
    ]
)
