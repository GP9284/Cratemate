// Temporary: prints pictures of the screens so they can be looked at. Delete this file before merging.
import AVFoundation
import SwiftData
import SwiftUI
import Testing
import Vision
@testable import CrateMate

private struct PretendCamera: ScanCamera {
    var session: AVCaptureSession? { nil }
    func start() async -> CameraState { .ready }
    func stop() {}
    func capture() async throws -> Data { Data() }
}

@MainActor
struct TemporaryPictures {
    /// Whether Apple's subject separation runs here at all.
    @Test func trySubjectSeparation() throws {
        let image = try #require(ImageCoding.decode(TestImage.disc(on: .brown), maxPixels: 1500))
        let request = VNGenerateForegroundInstanceMaskRequest()
        do {
            try VNImageRequestHandler(cgImage: image).perform([request])
            print("SUBJECT found \(request.results?.first?.allInstances.count ?? 0)")
        } catch {
            print("SUBJECT failed: \(error)")
        }
    }

    @Test func photographDiscs() async throws {
        let original = TestImage.disc(squash: 0.92, angle: 0.5, on: .brown)
        let library = try await SampleLibrary(recordCount: 2)
        ScreenLibrary.keep(library.container)
        let context = library.container.mainContext
        let records = try context.fetch(FetchDescriptor<Record>(sortBy: [SortDescriptor(\.title)]))

        let cut = try await StoredImage.cutDisc(original, guide: ScanView.guide)
        var found = ScanFlow(startingAt: .disc)
        found.take(cut.image, preview: try await cut.image.preview(maxPixels: 800),
                   source: .init(original: original, crop: .disc(cut.disc), isGuess: false))
        var done = found
        done.keep()
        done.moveOn()
        try records[0].add([Scan(subject: .disc, image: cut.image, discSide: "A")], replacing: nil, in: context)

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

        func sleeve(_ record: Record) -> some View {
            let color = CoverView.color(of: record)
            return SleeveView(record: record, ink: color.ink, background: color.color, side: .disc) { _ in }
                .padding(20)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .foregroundStyle(color.ink)
                .background(color.color)
        }
        try await photograph("a-capture", ScanView(camera: PretendCamera(), flow: ScanFlow(startingAt: .disc)) { _ in })
        try await photograph("b-found", ScanView(camera: PretendCamera(), flow: found) { _ in })
        try await photograph("c-summary", ScanView(camera: PretendCamera(), flow: done) { _ in })
        let photo = try await StoredImage.preview(of: original, maxPixels: 1200)
        try await photograph("d-editor", CircleEditor(
            photo: photo, disc: cut.disc, reset: .middle(ScanView.guide, aspect: 0.75), cancel: {}, done: { _ in }
        ).foregroundStyle(.white).background(.black))
        try await photograph("e-record", sleeve(records[0]))
        try await photograph("f-nodisc", sleeve(records[1]), .accessibility3)
        try await photograph("g-viewer", SleeveViewer(record: records[0], start: SleevePage.all(of: records[0])
            .first { $0.subject == .disc }!.id))
        try await photograph("h-list", NavigationStack { SleevePhotosView(record: records[0]) })
        let disc = try #require(await library.thumbnails.largeImage(for: records[0].shareablePhotos
            .first { $0.subject == .disc }!.imageID!))
        let card = try #require(ShareCard(record: records[0], options: ShareOptions(), photo: disc).picture())
        try await photograph("i-share", Image(uiImage: card).resizable().scaledToFit())
    }
}
