import CoreGraphics
import SwiftUI

/// The most common colour in a cover, for sorting and tinting.
struct MainColor: RawRepresentable, Equatable, Sendable {
    /// Red, green and blue, as in 0xRRGGBB. This is saved, so don't change it.
    let rawValue: Int

    init(rawValue: Int) {
        self.rawValue = rawValue
    }

    /// `nil` if the image is fully transparent.
    init?(of image: CGImage) {
        let side = 40
        guard let context = CGContext(
            data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4,
            space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ), let data = context.data else { return nil }
        context.interpolationQuality = .medium
        context.draw(image, in: CGRect(x: 0, y: 0, width: side, height: side))
        let bytes = data.assumingMemoryBound(to: UInt8.self)

        // Similar colours are counted together, then the largest group is averaged.
        var groups: [Int: (count: Int, red: Int, green: Int, blue: Int)] = [:]
        for pixel in 0..<side * side {
            let red = Int(bytes[pixel * 4]), green = Int(bytes[pixel * 4 + 1]), blue = Int(bytes[pixel * 4 + 2])
            guard bytes[pixel * 4 + 3] > 200 else { continue }
            let key = (red / 43) * 36 + (green / 43) * 6 + blue / 43
            let group = groups[key] ?? (0, 0, 0, 0)
            groups[key] = (group.count + 1, group.red + red, group.green + green, group.blue + blue)
        }
        // The key settles ties, so the same image always gives the same answer.
        guard let main = groups.max(by: { ($0.value.count, $0.key) < ($1.value.count, $1.key) })?.value else { return nil }
        rawValue = (main.red / main.count) << 16 | (main.green / main.count) << 8 | main.blue / main.count
    }

    var red: Int { rawValue >> 16 & 0xFF }
    var green: Int { rawValue >> 8 & 0xFF }
    var blue: Int { rawValue & 0xFF }

    var color: Color {
        Color(.sRGB, red: Double(red) / 255, green: Double(green) / 255, blue: Double(blue) / 255)
    }

    /// Black or white, whichever is easier to read on this colour.
    var ink: Color {
        func linear(_ value: Int) -> Double {
            let value = Double(value) / 255
            return value <= 0.04045 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)
        }
        let luminance = 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
        return luminance > 0.179 ? .black : .white
    }

    /// Runs through the rainbow from red to pink, then greys from black to white.
    var sortPosition: Double {
        let highest = max(red, green, blue), range = highest - min(red, green, blue)
        guard range >= 40 else { return 1000 + Double(highest) }
        let sixth: Double = if highest == red {
            Double(green - blue) / Double(range)
        } else if highest == green {
            Double(blue - red) / Double(range) + 2
        } else {
            Double(red - green) / Double(range) + 4
        }
        // Starting a little before pure red keeps all the reds together.
        return (sixth * 60 + 380).truncatingRemainder(dividingBy: 360)
    }
}
