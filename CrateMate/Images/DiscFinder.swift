import CoreGraphics
import Foundation

/// The edge of a disc on a photo. A disc seen at an angle looks oval.
struct DiscShape: Equatable, Sendable {
    /// As fractions of the photo's width and height from its top left.
    var centre: CGPoint
    /// Half of the oval's longer width, as a fraction of the photo's width.
    var radius: Double
    /// The oval's shorter width divided by its longer one. 1 is a circle.
    var squash = 1.0
    /// Which way the longer width runs, in radians clockwise from level.
    var angle = 0.0

    /// A circle in the middle of a photo, covering `fraction` of its shorter side.
    /// - Parameter aspect: The photo's width divided by its height.
    static func middle(_ fraction: Double, aspect: Double) -> DiscShape {
        DiscShape(centre: CGPoint(x: 0.5, y: 0.5), radius: fraction * min(1, 1 / aspect) / 2)
    }

    /// Moves the centre, without letting it leave the photo.
    mutating func move(to point: CGPoint) {
        centre = CGPoint(x: min(max(point.x, 0), 1), y: min(max(point.y, 0), 1))
    }

    /// Makes it larger or smaller, keeping its shape.
    mutating func resize(to radius: Double) {
        self.radius = min(max(radius, 0.05), 1.5)
    }
}

/// Finds a disc in a photo by its ring of edges, and cuts it out. Blocks while it works.
enum DiscFinder {
    /// Small enough to search quickly, and big enough to place the edge.
    static let searchPixels = 320

    /// The disc, if its edge can be made out. `image` is upright.
    static func find(in image: CGImage) -> DiscShape? {
        guard let grey = Grey(image) else { return nil }
        // A dark disc on a dark surface has a faint edge, so a second look counts fainter ones.
        return find(in: grey, faintest: 60) ?? find(in: grey, faintest: 20)
    }

    /// The disc alone, as a true circle on a clear background.
    static func cut(_ image: CGImage, to disc: DiscShape, maxPixels: Int) -> CGImage? {
        let width = Double(image.width), height = Double(image.height)
        let radius = disc.radius * width
        let side = Int(min(radius * 2, Double(maxPixels)).rounded())
        let colors = image.colorSpace.flatMap { $0.model == .rgb ? $0 : nil } ?? CGColorSpace(name: CGColorSpace.sRGB)!
        guard side > 0, disc.squash > 0, let context = CGContext(
            data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0,
            space: colors, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else { return nil }
        context.interpolationQuality = .high
        context.addEllipse(in: CGRect(x: 0, y: 0, width: side, height: side))
        context.clip()

        // Counts down from the top, as measurements on the photo do.
        context.translateBy(x: 0, y: Double(side))
        context.scaleBy(x: 1, y: -1)
        // Puts the disc's centre in the middle, and widens the oval the short way until it's round.
        let scale = Double(side) / 2 / radius
        context.translateBy(x: Double(side) / 2, y: Double(side) / 2)
        context.scaleBy(x: scale, y: scale)
        context.rotate(by: disc.angle)
        context.scaleBy(x: 1, y: 1 / disc.squash)
        context.rotate(by: -disc.angle)
        context.translateBy(x: -disc.centre.x * width, y: -disc.centre.y * height)
        // Pictures draw the other way up.
        context.translateBy(x: 0, y: height)
        context.scaleBy(x: 1, y: -1)
        context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        return context.makeImage()
    }

    // MARK: Searching

    /// A small grey copy, a little blurred so that grain and dust don't count as edges.
    private struct Grey {
        let width: Int
        let height: Int
        var pixels: [Float]

        init?(_ image: CGImage) {
            let scale = min(1, Double(DiscFinder.searchPixels) / Double(max(image.width, image.height)))
            let width = Int(Double(image.width) * scale), height = Int(Double(image.height) * scale)
            guard width > 8, height > 8 else { return nil }
            var bytes = [UInt8](repeating: 0, count: width * height)
            let isDrawn = bytes.withUnsafeMutableBytes { buffer -> Bool in
                guard let context = CGContext(
                    data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width,
                    space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue
                ) else { return false }
                context.interpolationQuality = .medium
                context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
                return true
            }
            guard isDrawn else { return nil }
            self.width = width
            self.height = height
            let sharp = bytes.map(Float.init)
            pixels = sharp
            for y in 1..<height - 1 {
                for x in 1..<width - 1 {
                    let i = y * width + x
                    var sum: Float = 0
                    sum += sharp[i - width - 1] + sharp[i - width] + sharp[i - width + 1]
                    sum += sharp[i - 1] + sharp[i] + sharp[i + 1]
                    sum += sharp[i + width - 1] + sharp[i + width] + sharp[i + width + 1]
                    pixels[i] = sum / 9
                }
            }
        }
    }

    /// A point where the shade changes, and the direction it changes in.
    private struct Edge {
        let x, y, dx, dy: Double
    }

    private static func edges(of grey: Grey, faintest: Float) -> [Edge] {
        let width = grey.width, height = grey.height, p = grey.pixels
        var across = [Float](repeating: 0, count: width * height)
        var down = across, size = across
        for y in 1..<height - 1 {
            for x in 1..<width - 1 {
                let i = y * width + x
                let right: Float = p[i - width + 1] + 2 * p[i + 1] + p[i + width + 1]
                let left: Float = p[i - width - 1] + 2 * p[i - 1] + p[i + width - 1]
                let below: Float = p[i + width - 1] + 2 * p[i + width] + p[i + width + 1]
                let above: Float = p[i - width - 1] + 2 * p[i - width] + p[i - width + 1]
                across[i] = right - left
                down[i] = below - above
                size[i] = (across[i] * across[i] + down[i] * down[i]).squareRoot()
            }
        }
        // Only the strongest tenth, so a patterned floor doesn't drown the disc.
        let threshold = max(faintest, size.sorted()[size.count * 9 / 10])
        var edges: [Edge] = []
        for y in 1..<height - 1 {
            for x in 1..<width - 1 {
                let i = y * width + x
                guard size[i] >= threshold else { continue }
                let dx = across[i] / size[i], dy = down[i] / size[i]
                // Only the crest of each edge.
                let step = Int(dy.rounded()) * width + Int(dx.rounded())
                guard size[i] >= size[i + step], size[i] > size[i - step] else { continue }
                edges.append(Edge(x: Double(x) + 0.5, y: Double(y) + 0.5, dx: Double(dx), dy: Double(dy)))
            }
        }
        return edges
    }

    /// Where the most edges point: each one votes for every place a centre could be.
    private static func centre(of edges: [Edge], width: Int, height: Int, radii: ClosedRange<Double>) -> CGPoint? {
        var votes = [Int](repeating: 0, count: width * height)
        let across = Double(width) * 0.2...Double(width) * 0.8, down = Double(height) * 0.2...Double(height) * 0.8
        for edge in edges {
            var radius = radii.lowerBound
            while radius <= radii.upperBound {
                for way in 0..<2 {
                    let reach = way == 0 ? radius : -radius
                    let x = edge.x + edge.dx * reach, y = edge.y + edge.dy * reach
                    if across.contains(x), down.contains(y) { votes[Int(y) * width + Int(x)] += 1 }
                }
                radius += 1.5
            }
        }
        var best = (votes: 0, x: 0, y: 0)
        for y in 1..<height - 1 {
            for x in 1..<width - 1 {
                var sum = 0
                for row in -1...1 {
                    for column in -1...1 { sum += votes[(y + row) * width + x + column] }
                }
                if sum > best.votes { best = (sum, x, y) }
            }
        }
        return best.votes > 0 ? CGPoint(x: Double(best.x) + 0.5, y: Double(best.y) + 0.5) : nil
    }

    private static func find(in grey: Grey, faintest: Float) -> DiscShape? {
        let short = Double(min(grey.width, grey.height))
        let radii = short * 0.22...short * 0.6
        let edges = edges(of: grey, faintest: faintest)
        guard let middle = centre(of: edges, width: grey.width, height: grey.height, radii: radii) else { return nil }

        // Edges that face the centre or away from it, sorted by which way they are from it.
        let sectors = 120
        var around = [[(distance: Double, point: CGPoint)]](repeating: [], count: sectors)
        for edge in edges {
            let x = edge.x - middle.x, y = edge.y - middle.y, distance = hypot(x, y)
            guard distance >= radii.lowerBound * 0.8, distance <= radii.upperBound * 1.1,
                  abs(x * edge.dx + y * edge.dy) > 0.9 * distance
            else { continue }
            let sector = min(sectors - 1, Int((atan2(y, x) + .pi) / (2 * .pi) * Double(sectors)))
            around[sector].append((distance, CGPoint(x: edge.x, y: edge.y)))
        }

        // The disc's edge is the widest ring that has edges most of the way round. Grooves and
        // the label make rings inside it.
        let tried = Array(stride(from: radii.lowerBound, through: radii.upperBound, by: 2))
        let counts = tried.map { radius in
            around.count { $0.contains { abs($0.distance - radius) <= radius * 0.08 } }
        }
        let needed = max(sectors / 2, (counts.max() ?? 0) * 3 / 4)
        guard let index = counts.lastIndex(where: { $0 >= needed }) else { return nil }
        let rough = tried[index]

        // An oval through the outermost edge in each direction, dropping the ones that don't fit.
        let rim = around.compactMap { sector in
            sector.filter { $0.distance >= rough * 0.8 && $0.distance <= rough * 1.05 }
                .max { $0.distance < $1.distance }?.point
        }
        var kept = rim
        for allowed in [6, 3.5, 2, 1.5] {
            guard let oval = Oval(fitting: kept, origin: middle, unit: rough) else { return nil }
            kept = rim.filter { oval.distance(to: $0) <= allowed }
        }
        // Half of the way round has to agree, or it isn't a disc.
        guard kept.count >= sectors / 2,
              let ellipse = Oval(fitting: kept, origin: middle, unit: rough)?.ellipse,
              ellipse.minor >= ellipse.major * 0.75,
              ellipse.major >= radii.lowerBound, ellipse.major <= radii.upperBound * 1.1,
              hypot(ellipse.centre.x - middle.x, ellipse.centre.y - middle.y) < rough * 0.2
        else { return nil }
        return DiscShape(
            centre: CGPoint(x: ellipse.centre.x / Double(grey.width), y: ellipse.centre.y / Double(grey.height)),
            // A touch small, so no ring of the surface shows round it.
            radius: ellipse.major * 0.99 / Double(grey.width),
            squash: ellipse.minor / ellipse.major, angle: ellipse.angle
        )
    }

    /// The oval that best fits some points, as au² + buv + cv² + du + ev = 1.
    private struct Oval {
        let a, b, c, d, e: Double
        /// What u and v are measured from, and in.
        let origin: CGPoint
        let unit: Double

        init?(fitting points: [CGPoint], origin: CGPoint, unit: Double) {
            guard points.count >= 6 else { return nil }
            var rows = [[Double]](repeating: [Double](repeating: 0, count: 6), count: 5)
            for point in points {
                let u: Double = (point.x - origin.x) / unit, v: Double = (point.y - origin.y) / unit
                let terms = [u * u, u * v, v * v, u, v]
                for i in 0..<5 {
                    for j in 0..<5 { rows[i][j] += terms[i] * terms[j] }
                    rows[i][5] += terms[i]
                }
            }
            // Solved by taking out one unknown at a time.
            for column in 0..<5 {
                var best = column
                for row in column..<5 where abs(rows[row][column]) > abs(rows[best][column]) { best = row }
                rows.swapAt(column, best)
                guard abs(rows[column][column]) > 1e-9 else { return nil }
                for row in 0..<5 where row != column {
                    let factor = rows[row][column] / rows[column][column]
                    for k in column..<6 { rows[row][k] -= factor * rows[column][k] }
                }
            }
            a = rows[0][5] / rows[0][0]
            b = rows[1][5] / rows[1][1]
            c = rows[2][5] / rows[2][2]
            d = rows[3][5] / rows[3][3]
            e = rows[4][5] / rows[4][4]
            self.origin = origin
            self.unit = unit
        }

        /// Roughly how far a point is from the oval.
        func distance(to point: CGPoint) -> Double {
            let u: Double = (point.x - origin.x) / unit, v: Double = (point.y - origin.y) / unit
            let value = a * u * u + b * u * v + c * v * v + d * u + e * v - 1
            let slope = hypot(2 * a * u + b * v + d, b * u + 2 * c * v + e)
            return slope > 0 ? abs(value) / slope * unit : .infinity
        }

        /// Its centre, half widths and direction. Nil if the best fit isn't an oval.
        var ellipse: (centre: CGPoint, major: Double, minor: Double, angle: Double)? {
            let determinant = 4 * a * c - b * b
            guard determinant > 0 else { return nil }
            let u = (b * e - 2 * c * d) / determinant, v = (b * d - 2 * a * e) / determinant
            var level = 1 - (a * u * u + b * u * v + c * v * v + d * u + e * v)
            // The same shape whichever sign it came out with.
            let sign: Double = a + c < 0 ? -1 : 1
            let p = a * sign, q = b * sign, r = c * sign
            level *= sign
            let mean = (p + r) / 2, spread = hypot((p - r) / 2, q / 2)
            guard level > 0, mean - spread > 0 else { return nil }
            var angle = abs(q) < 1e-12 ? (p <= r ? 0 : Double.pi / 2) : atan2(mean - spread - p, q / 2)
            // Either end of the longer width will do. Kept near level.
            if angle <= -Double.pi / 2 { angle += .pi }
            return (
                CGPoint(x: origin.x + u * unit, y: origin.y + v * unit),
                (level / (mean - spread)).squareRoot() * unit,
                (level / (mean + spread)).squareRoot() * unit,
                angle
            )
        }
    }
}
