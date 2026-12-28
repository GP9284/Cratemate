#if DEBUG
import SwiftData
import SwiftUI

/// A made-up library, for previews and for checking how large collections perform.
struct SampleLibrary {
    let container: ModelContainer
    let thumbnails: ThumbnailStore

    @MainActor
    init(recordCount: Int) async throws {
        let folder = URL.temporaryDirectory.appending(path: "SampleLibrary-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        container = try LibraryStore.open(at: folder.appending(path: "library.store"))
        thumbnails = ThumbnailStore(container: container, folder: folder.appending(path: "Thumbnails"))

        var covers: [StoredImage] = []
        for index in 0..<min(recordCount, 12) {
            covers.append(try await StoredImage(compressing: Self.cover(hue: Double(index) / 12)))
        }
        // Every photo has its own ID, so every thumbnail is made separately, as in a real library.
        for index in 0..<recordCount {
            let record = Record(title: "Record \(index + 1)", artist: "Artist \(index % 100 + 1)")
            container.mainContext.insert(record)
            record.photos = [Photo(subject: .front, image: covers[index % covers.count])]
        }
        try container.mainContext.save()
    }

    /// Full size, with enough detail to take a realistic time to decode.
    @MainActor
    private static func cover(hue: Double) -> Data {
        let size = CGFloat(StoredImage.maxPixels)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: size, height: size), format: format)
            .jpegData(withCompressionQuality: 0.9) { context in
                for ring in 0..<60 {
                    UIColor(hue: hue, saturation: 0.7, brightness: ring.isMultiple(of: 2) ? 0.9 : 0.5, alpha: 1).setFill()
                    let inset = CGFloat(ring) * size / 120
                    context.cgContext.fillEllipse(in: CGRect(x: 0, y: 0, width: size, height: size).insetBy(dx: inset, dy: inset))
                }
            }
    }
}

private struct SampleGrid: View {
    @Query private var photos: [Photo]

    var body: some View {
        ScrollView {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 110))]) {
                ForEach(photos) { photo in
                    ThumbnailView(imageID: photo.imageID) { Color.gray.opacity(0.2) }
                        .aspectRatio(1, contentMode: .fit)
                }
            }
        }
    }
}

private struct SampleGridLoader: View {
    @State private var library: SampleLibrary?

    var body: some View {
        if let library {
            SampleGrid()
                .modelContainer(library.container)
                .environment(\.thumbnails, library.thumbnails)
        } else {
            ProgressView("Making 1,000 records")
                .task { library = try? await SampleLibrary(recordCount: 1000) }
        }
    }
}

#Preview("Scroll 1,000 covers") {
    SampleGridLoader()
}
#endif
