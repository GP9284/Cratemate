// Temporary: prints pictures of the screens so they can be looked at. Delete this file before merging.
import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
struct TemporaryPictures {
    @Test func photographRatings() async throws {
        let library = try await SampleLibrary(recordCount: 8)
        ScreenLibrary.keep(library.container)
        let context = library.container.mainContext
        let records = try context.fetch(FetchDescriptor<Record>(sortBy: [SortDescriptor(\.title)]))
        for (index, record) in records.prefix(5).enumerated() { try record.rate(Rating(rawValue: 5 - index), in: context) }
        let bare = Record(title: "No Cover Yet", artist: "June")
        context.insert(bare)
        try context.save()

        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        func photograph(_ name: String, _ view: some View, _ size: DynamicTypeSize = .large) async throws {
            let window = UIWindow(windowScene: scene)
            window.rootViewController = UIHostingController(rootView: view
                .dynamicTypeSize(size).modelContainer(library.container).environment(\.thumbnails, library.thumbnails))
            window.makeKeyAndVisible()
            try await Task.sleep(for: .seconds(4))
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

        let defaults = UserDefaults.standard
        defaults.set("wall", forKey: "libraryMode")
        defaults.set("rating", forKey: "librarySort")
        try await photograph("a-three", RecordView(record: records[2]) {})
        try await photograph("b-unrated", RecordView(record: bare) {})
        try await photograph("c-large", RecordView(record: records[0]) {}, .accessibility3)
        try await photograph("d-largeunrated", RecordView(record: bare) {}, .accessibility3)
        try await photograph("e-sorted", LibraryView())
        try await photograph("f-filtered", LibraryView(filter: LibraryFilter(minimumRating: .four)))
        for key in ["libraryMode", "librarySort"] { defaults.removeObject(forKey: key) }
    }
}
