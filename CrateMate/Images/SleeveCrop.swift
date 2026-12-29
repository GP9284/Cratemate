import CoreImage
import CoreImage.CIFilterBuiltins
import Vision

/// The four corners of a sleeve on a photo, as fractions of the photo's width and height
/// from its top left.
struct Corners: Equatable, Sendable {
    /// Clockwise from the top left.
    private(set) var points: [CGPoint]

    init(_ topLeft: CGPoint, _ topRight: CGPoint, _ bottomRight: CGPoint, _ bottomLeft: CGPoint) {
        points = [topLeft, topRight, bottomRight, bottomLeft]
    }

    /// Four points in any order.
    init(unordered: [CGPoint]) {
        let middle = Self.middle(of: unordered)
        // Measured downwards, a growing angle goes clockwise.
        let clockwise = unordered.sorted { atan2($0.y - middle.y, $0.x - middle.x) < atan2($1.y - middle.y, $1.x - middle.x) }
        let first = clockwise.indices.min { clockwise[$0].x + clockwise[$0].y < clockwise[$1].x + clockwise[$1].y } ?? 0
        points = clockwise.indices.map { clockwise[($0 + first) % clockwise.count] }
    }

    static let whole = Corners(.zero, CGPoint(x: 1, y: 0), CGPoint(x: 1, y: 1), CGPoint(x: 0, y: 1))

    /// A square in the middle of a photo.
    /// - Parameters:
    ///   - fraction: How much of the photo's shorter side it covers.
    ///   - aspect: The photo's width divided by its height.
    static func square(_ fraction: Double, aspect: Double) -> Corners {
        let width = fraction * min(1, 1 / aspect), height = fraction * min(1, aspect)
        let left = (1 - width) / 2, top = (1 - height) / 2
        return Corners(
            CGPoint(x: left, y: top), CGPoint(x: left + width, y: top),
            CGPoint(x: left + width, y: top + height), CGPoint(x: left, y: top + height)
        )
    }

    /// How much of the photo is inside.
    var area: Double {
        abs(edges.reduce(0) { $0 + $1.from.x * $1.to.y - $1.to.x * $1.from.y }) / 2
    }

    /// No corner is pushed in, and no two sides cross. Anything else can't be flattened.
    var isUsable: Bool {
        (0..<4).allSatisfy { Self.side(of: points[($0 + 2) % 4], from: points[$0], to: points[($0 + 1) % 4]) > 0 } && area > 0.01
    }

    func contains(_ point: CGPoint) -> Bool {
        edges.allSatisfy { Self.side(of: point, from: $0.from, to: $0.to) >= 0 }
    }

    /// Drawn in towards the middle.
    func inset(by fraction: Double) -> Corners {
        let middle = Self.middle(of: points)
        var result = self
        result.points = points.map {
            CGPoint(x: $0.x + (middle.x - $0.x) * fraction, y: $0.y + (middle.y - $0.y) * fraction)
        }
        return result
    }

    /// Moves one corner, without letting it leave the photo.
    mutating func move(_ corner: Int, to point: CGPoint) {
        points[corner] = CGPoint(x: min(max(point.x, 0), 1), y: min(max(point.y, 0), 1))
    }

    /// The width and height of the shape in pixels, taking each as the average of its two sides.
    func size(width: Int, height: Int) -> CGSize {
        func length(_ a: Int, _ b: Int) -> Double {
            hypot((points[a].x - points[b].x) * Double(width), (points[a].y - points[b].y) * Double(height))
        }
        return CGSize(width: (length(0, 1) + length(3, 2)) / 2, height: (length(0, 3) + length(1, 2)) / 2)
    }

    private var edges: [(from: CGPoint, to: CGPoint)] {
        points.indices.map { (points[$0], points[($0 + 1) % points.count]) }
    }

    /// Positive on the inside of a side that runs clockwise.
    private static func side(of point: CGPoint, from: CGPoint, to: CGPoint) -> Double {
        (to.x - from.x) * (point.y - from.y) - (to.y - from.y) * (point.x - from.x)
    }

    private static func middle(of points: [CGPoint]) -> CGPoint {
        CGPoint(
            x: points.map(\.x).reduce(0, +) / Double(points.count),
            y: points.map(\.y).reduce(0, +) / Double(points.count)
        )
    }
}

/// Finds a sleeve in a photo, and flattens it as if seen head on. Blocks while it works.
enum SleeveCrop {
    /// The corners of the sleeve, if its edges can be made out. `image` is upright.
    static func find(in image: CGImage, isSquare: Bool) -> Corners? {
        if let found = look(in: image, isSquare: isSquare) { return found }
        // A dark sleeve on a dark floor, or a white one on a pale floor, has faint edges.
        // Spreading out the dark shades, then the pale ones, can bring them up.
        for power in [Float(0.4), 2.5] {
            if let spread = spreadShades(of: image, power: power), let found = look(in: spread, isSquare: isSquare) {
                return found
            }
        }
        return nil
    }

    /// What's inside the corners, seen head on, no larger than `maxPixels` on its longest side.
    static func flatten(_ image: CGImage, to corners: Corners, isSquare: Bool, maxPixels: Int) -> CGImage? {
        let width = Double(image.width), height = Double(image.height)
        // Core Image counts up from the bottom.
        let points = corners.points.map { CGPoint(x: $0.x * width, y: (1 - $0.y) * height) }
        let filter = CIFilter.perspectiveCorrection()
        filter.inputImage = CIImage(cgImage: image)
        filter.topLeft = points[0]
        filter.topRight = points[1]
        filter.bottomRight = points[2]
        filter.bottomLeft = points[3]
        let colors = image.colorSpace.flatMap { $0.model == .rgb ? $0 : nil } ?? CGColorSpace(name: CGColorSpace.sRGB)!
        guard let output = filter.outputImage,
              let flat = CIContext().createCGImage(output, from: output.extent, format: .RGBA8, colorSpace: colors)
        else { return nil }

        var size = corners.size(width: image.width, height: image.height)
        if isSquare {
            // A sleeve is square, however it looked from where the photo was taken.
            let side = (size.width + size.height) / 2
            size = CGSize(width: side, height: side)
        }
        let scale = min(1, Double(maxPixels) / max(size.width, size.height))
        let across = Int((size.width * scale).rounded()), down = Int((size.height * scale).rounded())
        guard across > 0, down > 0, let context = CGContext(
            data: nil, width: across, height: down, bitsPerComponent: 8, bytesPerRow: 0,
            space: colors, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
        ) else { return nil }
        context.interpolationQuality = .high
        context.draw(flat, in: CGRect(x: 0, y: 0, width: across, height: down))
        return context.makeImage()
    }

    private static func look(in image: CGImage, isSquare: Bool) -> Corners? {
        let request = VNDetectRectanglesRequest()
        request.minimumAspectRatio = isSquare ? 0.6 : 0.2
        request.maximumAspectRatio = 1
        request.minimumSize = 0.3
        request.quadratureTolerance = 25
        request.maximumObservations = 12
        guard (try? VNImageRequestHandler(cgImage: image).perform([request])) != nil else { return nil }

        let shapes = (request.results ?? []).map { found in
            // Vision also counts up from the bottom.
            Corners(unordered: [found.topLeft, found.topRight, found.bottomRight, found.bottomLeft].map {
                CGPoint(x: $0.x, y: 1 - $0.y)
            })
        }
        return shapes
            .filter { shape in
                let size = shape.size(width: image.width, height: image.height)
                let isShapedRight = !isSquare || min(size.width, size.height) > 0.65 * max(size.width, size.height)
                return isShapedRight && shape.isUsable && shape.area > 0.15
                    && shape.contains(CGPoint(x: 0.5, y: 0.5))
            }
            // Artwork on the sleeve makes smaller rectangles, so the biggest wins.
            .max { $0.area < $1.area }
    }

    private static func spreadShades(of image: CGImage, power: Float) -> CGImage? {
        let filter = CIFilter.gammaAdjust()
        filter.inputImage = CIImage(cgImage: image)
        filter.power = power
        return filter.outputImage.flatMap { CIContext().createCGImage($0, from: $0.extent) }
    }
}
