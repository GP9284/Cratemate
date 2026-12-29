import SwiftData
import SwiftUI

/// Makes small versions of photos for lists, and keeps them in memory and on disk.
///
/// The files live in the system's caches folder: they aren't backed up or
/// synced, and any that are missing are made again from the saved photo.
actor ThumbnailStore {
    static let maxPixels = 600

    // Reading and decoding block, so the actor runs on its own queue and not on
    // Swift's shared threads.
    private let queue = DispatchSerialQueue(label: "ThumbnailStore", qos: .userInitiated)
    nonisolated var unownedExecutor: UnownedSerialExecutor { queue.asUnownedSerialExecutor() }

    private let container: ModelContainer
    private let folder: URL
    // NSCache is safe to use from any thread.
    private nonisolated(unsafe) let memory = NSCache<NSUUID, UIImage>()

    init(container: ModelContainer, folder: URL = .cachesDirectory.appending(path: "Thumbnails")) {
        self.container = container
        self.folder = folder
        memory.totalCostLimit = 100_000_000
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }

    /// The thumbnail, if it's already in memory. Lets a list show it without a flicker.
    nonisolated func cachedThumbnail(for imageID: UUID) -> UIImage? {
        memory.object(forKey: imageID as NSUUID)
    }

    /// Loads or makes a thumbnail. The photo must have been saved first.
    ///
    /// Requests run one at a time, so cancelled ones, such as covers that have
    /// scrolled past, are dropped cheaply when their turn comes.
    func thumbnail(for imageID: UUID) -> UIImage? {
        if let image = cachedThumbnail(for: imageID) { return image }
        guard !Task.isCancelled else { return nil }

        return autoreleasepool {
            guard let thumbnail = readFile(for: imageID) ?? makeThumbnail(for: imageID) else { return nil }
            let image = UIImage(cgImage: thumbnail)
            memory.setObject(image, forKey: imageID as NSUUID, cost: thumbnail.bytesPerRow * thumbnail.height)
            return image
        }
    }

    /// Big enough to fill the width of a phone. Too big to keep in memory once it's off screen.
    func largeImage(for imageID: UUID) -> UIImage? {
        guard !Task.isCancelled else { return nil }
        return autoreleasepool { decodePhoto(imageID, maxPixels: 1400).map { UIImage(cgImage: $0) } }
    }

    /// The saved photo at full size, for zooming in.
    func fullImage(for imageID: UUID) -> UIImage? {
        guard !Task.isCancelled else { return nil }
        return autoreleasepool { decodePhoto(imageID, maxPixels: StoredImage.maxPixels).map { UIImage(cgImage: $0) } }
    }

    private func decodePhoto(_ imageID: UUID, maxPixels: Int) -> CGImage? {
        // A new context each time, so full-size images don't build up in memory.
        let context = ModelContext(container)
        let id: UUID? = imageID
        var photos = FetchDescriptor<Photo>(predicate: #Predicate { $0.imageID == id })
        photos.fetchLimit = 1
        guard let data = try? context.fetch(photos).first?.imageData else { return nil }
        return ImageCoding.decode(data, maxPixels: maxPixels)
    }

    private func file(for imageID: UUID) -> URL {
        folder.appending(path: "\(imageID.uuidString).heic")
    }

    private func readFile(for imageID: UUID) -> CGImage? {
        guard let data = try? Data(contentsOf: file(for: imageID)) else { return nil }
        return ImageCoding.decode(data, maxPixels: Self.maxPixels)
    }

    private func makeThumbnail(for imageID: UUID) -> CGImage? {
        guard let thumbnail = decodePhoto(imageID, maxPixels: Self.maxPixels) else { return nil }
        try? ImageCoding.encode(thumbnail, quality: 0.7)?.write(to: file(for: imageID), options: .atomic)
        return thumbnail
    }
}

extension EnvironmentValues {
    @Entry var thumbnails: ThumbnailStore?
}
