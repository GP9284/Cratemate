import UIKit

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
    let mainColor: MainColor?

    // Compressing blocks its thread, so it gets one of its own. On Swift's shared
    // threads, a few images at once could stop all other async work. One at a
    // time also keeps memory use down.
    private static let queue = DispatchQueue(label: "StoredImage", qos: .userInitiated)

    /// Works away from the main thread. Location and other hidden details in
    /// the original are not kept.
    /// - Parameter square: Cuts a square from the middle, this much of the shorter side wide.
    init(compressing original: Data, croppedToSquare square: Double? = nil) async throws {
        (data, mainColor) = try await Self.onQueue { try Self.compress(original, square: square) }
    }

    /// A small copy to show on screen before the image has been saved.
    func preview(maxPixels: Int) async throws -> UIImage {
        try await Self.onQueue { [data] in
            guard let image = ImageCoding.decode(data, maxPixels: maxPixels) else { throw Failure.unreadable }
            return UIImage(cgImage: image)
        }
    }

    private static func onQueue<Value: Sendable>(
        _ work: @escaping @Sendable () throws -> Value
    ) async throws -> Value {
        try await withCheckedThrowingContinuation { continuation in
            queue.async {
                continuation.resume(with: Result { try autoreleasepool { try work() } })
            }
        }
    }

    private static func compress(_ original: Data, square: Double?) throws -> (Data, MainColor?) {
        // Decoded larger when it's going to be cut down, to keep the detail.
        guard var image = ImageCoding.decode(original, maxPixels: square == nil ? maxPixels : maxPixels * 4 / 3) else {
            throw Failure.unreadable
        }
        if let square {
            let side = (Double(min(image.width, image.height)) * square).rounded(.down)
            let middle = CGRect(
                x: (Double(image.width) - side) / 2, y: (Double(image.height) - side) / 2, width: side, height: side
            ).integral
            guard let cropped = image.cropping(to: middle) else { throw Failure.unreadable }
            image = cropped
        }
        guard let data = ImageCoding.encode(image, quality: 0.8) else {
            throw Failure.couldNotCompress
        }
        return (data, MainColor(of: image))
    }
}
