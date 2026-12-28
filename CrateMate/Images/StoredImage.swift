import Foundation

/// An image that has been resized and compressed, ready to save.
///
/// `Photo` only accepts this type, so an original straight from the camera
/// can't end up in the library by mistake.
struct StoredImage: Equatable, Sendable {
    enum Failure: Error {
        case unreadable
        case couldNotCompress
    }

    /// Large enough to zoom in and read liner notes.
    static let maxPixels = 3000

    let data: Data

    /// Works away from the main thread. Location and other hidden details in
    /// the original are not kept.
    init(compressing original: Data) async throws {
        data = try autoreleasepool {
            guard let image = ImageCoding.decode(original, maxPixels: Self.maxPixels) else {
                throw Failure.unreadable
            }
            guard let data = ImageCoding.encode(image, quality: 0.8) else {
                throw Failure.couldNotCompress
            }
            return data
        }
    }
}
