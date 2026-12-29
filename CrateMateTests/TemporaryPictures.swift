// Temporary: prints pictures of the screens so they can be looked at. Delete this file before merging.
import AVFoundation
import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

private struct PretendCamera: ScanCamera {
    var state = CameraState.ready
    var session: AVCaptureSession? { nil }
    func start() async -> CameraState { state }
    func stop() {}
    func capture() async throws -> Data { TestImage.jpeg(width: 1200, height: 1600, color: .systemTeal) }
}

@MainActor
struct TemporaryPictures {
    @Test func photographScanning() async throws {
        let library = try await SampleLibrary(recordCount: 3)
        ScreenLibrary.keep(library.container)
        let context = library.container.mainContext
        let records = try context.fetch(FetchDescriptor<Record>(sortBy: [SortDescriptor(\.title)]))
        let wide = try await StoredImage(compressing: TestImage.jpeg(width: 1600, height: 800, color: .systemOrange))
        let square = try await StoredImage(compressing: TestImage.jpeg(width: 800, height: 800, color: .systemTeal))
        records[0].add([Scan(subject: .back, image: square), Scan(subject: .inside, image: wide)])
        try context.save()

        var review = ScanFlow()
        review.take(square, preview: try await square.preview(maxPixels: 800))
        var done = review
        done.keep()
        done.take(square, preview: try await square.preview(maxPixels: 800))
        done.keep()
        done.take(wide, preview: try await wide.preview(maxPixels: 800))
        done.keep()
        done.moveOn()
        var inside = ScanFlow()
        inside.moveOn()
        inside.moveOn()

        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        func photograph(_ name: String, _ view: some View, _ size: DynamicTypeSize = .large) async throws {
            let window = UIWindow(windowScene: scene)
            window.rootViewController = UIHostingController(rootView: view
                .dynamicTypeSize(size).modelContainer(library.container).environment(\.thumbnails, library.thumbnails))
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

        try await photograph("a-front", ScanView(camera: PretendCamera()) { _ in })
        try await photograph("b-inside", ScanView(camera: PretendCamera(), flow: inside) { _ in })
        try await photograph("c-denied", ScanView(camera: PretendCamera(state: .denied)) { _ in }, .accessibility3)
        try await photograph("d-review", ScanView(camera: PretendCamera(), flow: review) { _ in })
        try await photograph("e-summary", ScanView(camera: PretendCamera(), flow: done) { _ in })
        try await photograph("f-record", ScrollView { RecordView(record: records[0]) {}.frame(height: 1000) }.defaultScrollAnchor(.bottom))
        try await photograph("g-editor", RecordEditor(record: records[1]))
    }
}
