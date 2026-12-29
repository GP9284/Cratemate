// Temporary: prints pictures of the screens so they can be looked at. Delete this file before merging.
import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
struct TemporaryPictures {
    @Test func photographSleeves() async throws {
        let library = try await SampleLibrary(recordCount: 3)
        ScreenLibrary.keep(library.container)
        let context = library.container.mainContext
        let records = try context.fetch(FetchDescriptor<Record>(sortBy: [SortDescriptor(\.title)]))
        let wide = try await StoredImage(compressing: TestImage.jpeg(width: 1600, height: 800, color: .systemOrange))
        let square = try await StoredImage(compressing: TestImage.jpeg(width: 800, height: 800, color: .systemTeal))
        records[0].add([Scan(subject: .back, image: square), Scan(subject: .inside, image: wide), Scan(subject: .inside, image: wide)])
        let bare = Record(title: "No Cover Yet", artist: "June")
        context.insert(bare)
        try context.save()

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

        func sleeve(_ record: Record, _ side: PhotoSubject) -> some View {
            let color = CoverView.color(of: record)
            return SleeveView(record: record, ink: color.ink, background: color.color, side: side) { _ in }
                .padding(20)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .foregroundStyle(color.ink)
                .background(color.color)
        }
        try await photograph("a-front", RecordView(record: records[0]) {})
        try await photograph("b-inside", sleeve(records[0], .inside))
        try await photograph("c-nocover", sleeve(bare, .front))
        try await photograph("d-noback", sleeve(records[1], .back), .accessibility3)
        let pages = SleevePage.all(of: records[0])
        try await photograph("e-viewer", SleeveViewer(record: records[0], start: pages[2].id))
        try await photograph("f-photos", SleevePhotosView(record: records[0]))
    }
}
