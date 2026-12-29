import SwiftData
import Testing
import UIKit
@testable import CrateMate

@MainActor
final class ThumbnailStoreTests {
    private let folder = URL.temporaryDirectory.appending(path: "ThumbnailStoreTests-\(UUID().uuidString)")
    private let container: ModelContainer
    private var thumbnailFolder: URL { folder.appending(path: "Thumbnails") }

    init() throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        container = try LibraryStore.open(at: folder.appending(path: "library.store"))
    }

    deinit {
        try? FileManager.default.removeItem(at: folder)
    }

    private func makeStore() -> ThumbnailStore {
        ThumbnailStore(container: container, folder: thumbnailFolder)
    }

    private func savePhoto(color: UIColor = .red) async throws -> Photo {
        let image = try await StoredImage(compressing: TestImage.jpeg(width: 2000, height: 1000, color: color))
        let photo = Photo(subject: .front, image: image)
        container.mainContext.insert(photo)
        try container.mainContext.save()
        return photo
    }

    @Test func makesASmallCopyAndKeepsItInMemory() async throws {
        let imageID = try #require(await savePhoto().imageID)
        let store = makeStore()
        #expect(store.cachedThumbnail(for: imageID) == nil)

        let thumbnail = try #require(await store.thumbnail(for: imageID))
        #expect(thumbnail.size == CGSize(width: 600, height: 300))
        #expect(store.cachedThumbnail(for: imageID) === thumbnail)
    }

    @Test func reusesTheFileAfterARelaunch() async throws {
        let photo = try await savePhoto()
        let imageID = try #require(photo.imageID)
        _ = await makeStore().thumbnail(for: imageID)

        // With the photo gone, only the file can provide it.
        container.mainContext.delete(photo)
        try container.mainContext.save()
        #expect(await makeStore().thumbnail(for: imageID) != nil)
    }

    @Test func rebuildsThumbnailsWhenTheFilesAreCleared() async throws {
        let imageID = try #require(await savePhoto().imageID)
        _ = await makeStore().thumbnail(for: imageID)
        try FileManager.default.removeItem(at: thumbnailFolder)
        #expect(await makeStore().thumbnail(for: imageID) != nil)
    }

    @Test func replacingAnImageShowsTheNewOne() async throws {
        let photo = try await savePhoto(color: .red)
        let store = makeStore()
        let oldID = try #require(photo.imageID)
        _ = await store.thumbnail(for: oldID)

        photo.setImage(try await StoredImage(compressing: TestImage.jpeg(width: 500, height: 500, color: .blue)))
        try container.mainContext.save()

        let newID = try #require(photo.imageID)
        #expect(newID != oldID)
        let thumbnail = try #require(await store.thumbnail(for: newID)?.cgImage)
        let pixel = TestImage.pixel(x: 100, y: 100, of: thumbnail)
        #expect(pixel[2] > 200 && pixel[0] < 50)
    }

    @Test func largeImagesAreSharperThanThumbnails() async throws {
        let imageID = try #require(await savePhoto().imageID)
        let image = try #require(await makeStore().largeImage(for: imageID))
        #expect(image.size == CGSize(width: 1400, height: 700))
        #expect(await makeStore().largeImage(for: UUID()) == nil)
    }

    @Test func unknownImagesHaveNoThumbnail() async {
        #expect(await makeStore().thumbnail(for: UUID()) == nil)
    }

    @Test func sampleLibraryHasAThumbnailForEveryRecord() async throws {
        let library = try await SampleLibrary(recordCount: 3)
        let photos = try library.container.mainContext.fetch(FetchDescriptor<Photo>())
        #expect(photos.count == 3)
        for photo in photos {
            let imageID = try #require(photo.imageID)
            #expect(await library.thumbnails.thumbnail(for: imageID) != nil)
        }
    }
}
