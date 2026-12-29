// Temporary: prints pictures of the screens so they can be looked at. Delete this file before merging.
import AVFoundation
import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

private struct PretendCamera: ScanCamera {
    var session: AVCaptureSession? { nil }
    func start() async -> CameraState { .ready }
    func stop() {}
    func capture() async throws -> Data { Data() }
}

@MainActor
struct TemporaryPictures {
    @Test func photographCropping() async throws {
        let tilted = [CGPoint(x: 0.12, y: 0.23), CGPoint(x: 0.86, y: 0.21), CGPoint(x: 0.91, y: 0.77), CGPoint(x: 0.09, y: 0.75)]
        let original = TestImage.sleeve(tilted, color: .systemTeal, on: .brown) { context in
            context.setFillColor(UIColor.white.cgColor)
            context.fillEllipse(in: CGRect(x: 450, y: 700, width: 600, height: 600))
        }
        let plain = TestImage.jpeg(width: 1500, height: 2000, color: .systemIndigo)

        func flow(_ data: Data) async throws -> ScanFlow {
            let cut = try await StoredImage.cutOut(data, isSquare: true, guide: ScanView.guide)
            var flow = ScanFlow()
            flow.take(cut.image, preview: try await cut.image.preview(maxPixels: 800),
                      source: .init(original: data, corners: cut.corners, isGuess: !cut.wasFound))
            return flow
        }
        let found = try await flow(original), guessed = try await flow(plain)

        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        func photograph(_ name: String, _ view: some View, _ size: DynamicTypeSize = .large) async throws {
            let window = UIWindow(windowScene: scene)
            window.rootViewController = UIHostingController(rootView: view.dynamicTypeSize(size))
            window.makeKeyAndVisible()
            try await Task.sleep(for: .seconds(3))
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            let data = UIGraphicsImageRenderer(bounds: window.bounds, format: format).jpegData(withCompressionQuality: 0.6) { _ in
                window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
            }.base64EncodedString()
            var index = 0, rest = Substring(data)
            while !rest.isEmpty {
                print("PHOTO \(name) \(index) \(rest.prefix(2000)) END")
                rest = rest.dropFirst(2000)
                index += 1
            }
            window.isHidden = true
        }

        func editor(_ corners: Corners) async throws -> some View {
            CornerEditor(photo: try await StoredImage.preview(of: original, maxPixels: 1200), corners: corners) {} done: { _ in }
                .foregroundStyle(.white).background(.black)
        }
        try await photograph("a-capture", ScanView(camera: PretendCamera()) { _ in })
        try await photograph("b-found", ScanView(camera: PretendCamera(), flow: found) { _ in })
        try await photograph("c-guessed", ScanView(camera: PretendCamera(), flow: guessed) { _ in })
        try await photograph("d-guessedlarge", ScanView(camera: PretendCamera(), flow: guessed) { _ in }, .accessibility3)
        try await photograph("e-editor", try await editor(try #require(found.pending?.source).corners))
        try await photograph("f-editorlarge", try await editor(.whole), .accessibility3)
    }
}
