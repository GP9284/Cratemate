import ImageIO
import UIKit
import UniformTypeIdentifiers

enum TestImage {
    static func jpeg(width: Int, height: Int, color: UIColor = .red) -> Data {
        draw(width: width, height: height, opaque: true) { context in
            color.setFill()
            context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        }.jpegData(compressionQuality: 0.9)!
    }

    /// A four-cornered sleeve lying on a plain surface. The corners are fractions of the photo,
    /// clockwise from the top left. `extra` draws on top, in pixels.
    static func sleeve(
        _ corners: [CGPoint], color: UIColor = .red, on surface: UIColor = .darkGray,
        width: Int = 1500, height: Int = 2000, worn: CGFloat = 0, extra: (CGContext) -> Void = { _ in }
    ) -> Data {
        draw(width: width, height: height, opaque: true) { context in
            surface.setFill()
            context.fill(CGRect(x: 0, y: 0, width: width, height: height))
            let points = corners.map { CGPoint(x: $0.x * CGFloat(width), y: $0.y * CGFloat(height)) }
            let path = CGMutablePath()
            path.move(to: CGPoint(x: (points[3].x + points[0].x) / 2, y: (points[3].y + points[0].y) / 2))
            for index in 0..<4 {
                path.addArc(tangent1End: points[index], tangent2End: points[(index + 1) % 4], radius: worn)
            }
            path.closeSubpath()
            context.cgContext.addPath(path)
            context.cgContext.setFillColor(color.cgColor)
            context.cgContext.fillPath()
            extra(context.cgContext)
        }.jpegData(compressionQuality: 0.9)!
    }

    /// A solid circle on a transparent background, like a cut-out disc.
    static func cutOutDisc(size: Int, color: UIColor = .black) -> Data {
        draw(width: size, height: size, opaque: false) { context in
            color.setFill()
            context.cgContext.fillEllipse(in: CGRect(x: 0, y: 0, width: size, height: size))
        }.pngData()!
    }

    /// As a phone held upright saves it: sideways pixels, a note to rotate them, and a location.
    static func rotatedPhotoWithLocation(width: Int, height: Int) -> Data {
        let source = CGImageSourceCreateWithData(jpeg(width: width, height: height) as CFData, nil)!
        let data = NSMutableData()
        let destination = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil)!
        CGImageDestinationAddImageFromSource(destination, source, 0, [
            kCGImagePropertyOrientation: 6,
            kCGImagePropertyGPSDictionary: [
                kCGImagePropertyGPSLatitude: 51.5, kCGImagePropertyGPSLatitudeRef: "N",
                kCGImagePropertyGPSLongitude: 0.1, kCGImagePropertyGPSLongitudeRef: "W",
            ],
        ] as CFDictionary)
        precondition(CGImageDestinationFinalize(destination))
        return data as Data
    }

    static func properties(of data: Data) -> [CFString: Any] {
        let source = CGImageSourceCreateWithData(data as CFData, nil)!
        return CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any] ?? [:]
    }

    /// Red, green, blue and alpha, from 0 to 255.
    static func pixel(x: Int, y: Int, of image: CGImage) -> [UInt8] {
        let context = CGContext(
            data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
            space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        )!
        context.draw(image, in: CGRect(x: -x, y: y - image.height + 1, width: image.width, height: image.height))
        let bytes = context.data!.assumingMemoryBound(to: UInt8.self)
        return (0..<4).map { bytes[$0] }
    }

    private static func draw(
        width: Int, height: Int, opaque: Bool, actions: (UIGraphicsImageRendererContext) -> Void
    ) -> UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = opaque
        return UIGraphicsImageRenderer(size: CGSize(width: width, height: height), format: format).image(actions: actions)
    }
}

extension TestImage {
    /// A disc lying on a plain surface. `centre` is in fractions of the photo and `radius` is a
    /// fraction of its width. Squashed and turned, it's a disc seen at an angle.
    static func disc(
        centre: CGPoint = CGPoint(x: 0.5, y: 0.5), radius: CGFloat = 0.38, squash: CGFloat = 1, angle: CGFloat = 0,
        color: UIColor = .black, on surface: UIColor = .lightGray, label: UIColor? = .systemYellow,
        labelSize: CGFloat = 0.33, width: Int = 1500, height: Int = 2000, extra: (CGContext) -> Void = { _ in }
    ) -> Data {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let size = CGSize(width: width, height: height)
        return UIGraphicsImageRenderer(size: size, format: format).image { context in
            surface.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            let graphics = context.cgContext
            graphics.saveGState()
            graphics.translateBy(x: centre.x * size.width, y: centre.y * size.height)
            graphics.rotate(by: angle)
            graphics.scaleBy(x: 1, y: squash)
            let r = radius * size.width
            func circle(_ radius: CGFloat) -> CGRect { CGRect(x: -radius, y: -radius, width: radius * 2, height: radius * 2) }
            graphics.setFillColor(color.cgColor)
            graphics.fillEllipse(in: circle(r))
            // Grooves, which shouldn't be taken for the edge.
            graphics.setStrokeColor(UIColor(white: 0.5, alpha: 0.35).cgColor)
            graphics.setLineWidth(3)
            for ring in stride(from: 0.45, through: 0.92, by: 0.08) { graphics.strokeEllipse(in: circle(r * ring)) }
            if let label {
                graphics.setFillColor(label.cgColor)
                graphics.fillEllipse(in: circle(r * labelSize))
                graphics.setFillColor(surface.cgColor)
                graphics.fillEllipse(in: circle(r * 0.03))
            }
            graphics.restoreGState()
            extra(graphics)
        }.jpegData(compressionQuality: 0.9)!
    }
}
