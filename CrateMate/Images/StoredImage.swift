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
    init(compressing original: Data) async throws {
        (data, mainColor) = try await Self.onQueue {
            try Self.compress(Self.decode(original, maxPixels: Self.maxPixels))
        }
    }

    /// A sleeve cut out of a photo at corners chosen by hand.
    init(cutting original: Data, to corners: Corners, isSquare: Bool) async throws {
        (data, mainColor) = try await Self.onQueue {
            try Self.compress(Self.flatten(Self.decode(original, maxPixels: Self.sourcePixels), to: corners, isSquare: isSquare))
        }
    }

    private init(data: Data, mainColor: MainColor?) {
        self.data = data
        self.mainColor = mainColor
    }

    /// A sleeve found in a photo.
    struct Cut: Sendable {
        let image: StoredImage
        /// Where on the photo it was cut.
        let corners: Corners
        /// False when its edges couldn't be made out, so the cut is only a guess.
        let wasFound: Bool
    }

    /// Finds the sleeve in a photo and flattens it. If its edges can't be made out, the
    /// front or back is cut to the guide it was taken with. Anything else is kept whole.
    /// - Parameters:
    ///   - isSquare: True for the front and back. They come out square.
    ///   - guide: How much of the shorter side the guide square covered, if there was one.
    static func cutOut(_ original: Data, isSquare: Bool, guide: Double?) async throws -> Cut {
        try await onQueue {
            let photo = try decode(original, maxPixels: sourcePixels)
            // Edges are easier to find in a smaller copy, and quicker.
            let found = SleeveCrop.find(in: try decode(original, maxPixels: 1500), isSquare: isSquare)
            let aspect = Double(photo.width) / Double(photo.height)
            // Drawn in a touch, so no sliver of floor shows along an edge.
            let square = isSquare ? guide.map { Corners.square($0, aspect: aspect) } : nil
            let corners = found?.inset(by: 0.008) ?? square ?? .whole
            let (data, color) = try compress(flatten(photo, to: corners, isSquare: isSquare))
            return Cut(image: StoredImage(data: data, mainColor: color), corners: corners, wasFound: found != nil)
        }
    }

    /// A disc found in a photo.
    struct DiscCut: Sendable {
        let image: StoredImage
        /// Where on the photo it was cut.
        let disc: DiscShape
        /// False when its edge couldn't be made out, so the cut is only a guess.
        let wasFound: Bool
    }

    /// Finds the disc in a photo and cuts it out as a circle on a clear background. If its
    /// edge can't be made out, cuts a circle from the middle.
    /// - Parameter guide: How much of the shorter side the guide circle covered, if there was one.
    static func cutDisc(_ original: Data, guide: Double?) async throws -> DiscCut {
        try await onQueue {
            let photo = try decode(original, maxPixels: sourcePixels)
            let found = DiscFinder.find(in: try decode(original, maxPixels: DiscFinder.searchPixels))
            let disc = found ?? .middle(guide ?? 0.9, aspect: Double(photo.width) / Double(photo.height))
            let (data, color) = try compress(circle(photo, disc))
            return DiscCut(image: StoredImage(data: data, mainColor: color), disc: disc, wasFound: found != nil)
        }
    }

    /// A disc cut out of a photo with a circle chosen by hand.
    init(cuttingDisc original: Data, to disc: DiscShape) async throws {
        (data, mainColor) = try await Self.onQueue {
            try Self.compress(Self.circle(Self.decode(original, maxPixels: Self.sourcePixels), disc))
        }
    }

    /// A photo that hasn't been cut or compressed, at a size to show on screen.
    static func preview(of original: Data, maxPixels: Int) async throws -> UIImage {
        try await onQueue { UIImage(cgImage: try decode(original, maxPixels: maxPixels)) }
    }

    /// The largest photo a sleeve is cut from. Camera photos are about this big.
    private static let sourcePixels = 4032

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

    private static func decode(_ original: Data, maxPixels: Int) throws -> CGImage {
        guard let image = ImageCoding.decode(original, maxPixels: maxPixels) else { throw Failure.unreadable }
        return image
    }

    private static func flatten(_ photo: CGImage, to corners: Corners, isSquare: Bool) throws -> CGImage {
        // The whole photo is left the shape it is. Making it square would stretch it.
        let isSquare = isSquare && corners != .whole
        guard let image = SleeveCrop.flatten(photo, to: corners, isSquare: isSquare, maxPixels: maxPixels) else {
            throw Failure.unreadable
        }
        return image
    }

    private static func circle(_ photo: CGImage, _ disc: DiscShape) throws -> CGImage {
        guard let image = DiscFinder.cut(photo, to: disc, maxPixels: maxPixels) else { throw Failure.unreadable }
        return image
    }

    private static func compress(_ image: CGImage) throws -> (Data, MainColor?) {
        guard let data = ImageCoding.encode(image, quality: 0.8) else {
            throw Failure.couldNotCompress
        }
        return (data, MainColor(of: image))
    }
}
