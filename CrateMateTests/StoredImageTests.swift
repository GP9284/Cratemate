import ImageIO
import Testing
import UIKit
@testable import CrateMate

struct StoredImageTests {
    private func decode(_ image: StoredImage) throws -> CGImage {
        try #require(UIImage(data: image.data)?.cgImage)
    }

    @Test func largeImagesAreShrunkAndKeepTheirShape() async throws {
        let image = try decode(await StoredImage(compressing: TestImage.jpeg(width: 4000, height: 2000)))
        #expect(image.width == 3000)
        #expect(image.height == 1500)
    }

    @Test func smallImagesAreNotEnlarged() async throws {
        let image = try decode(await StoredImage(compressing: TestImage.jpeg(width: 300, height: 200)))
        #expect(image.width == 300)
        #expect(image.height == 200)
    }

    @Test func photosAreTurnedUprightAndLoseTheirLocation() async throws {
        let original = TestImage.rotatedPhotoWithLocation(width: 800, height: 400)
        #expect(TestImage.properties(of: original)[kCGImagePropertyGPSDictionary] != nil)

        let stored = try await StoredImage(compressing: original)
        let image = try decode(stored)
        #expect(image.width == 400)
        #expect(image.height == 800)
        #expect(TestImage.properties(of: stored.data)[kCGImagePropertyGPSDictionary] == nil)
    }

    @Test func transparentBackgroundsAreKept() async throws {
        let image = try decode(await StoredImage(compressing: TestImage.cutOutDisc(size: 400)))
        #expect(TestImage.pixel(x: 2, y: 2, of: image)[3] < 10)
        #expect(TestImage.pixel(x: 200, y: 200, of: image)[3] > 245)
    }

    @Test func filesThatAreNotImagesAreRejected() async {
        await #expect(throws: StoredImage.Failure.unreadable) {
            try await StoredImage(compressing: Data("not an image".utf8))
        }
    }

    // Temporary: finds which step loses the disc.
    @Test func measureTransparency() throws {
        func describe(_ step: String, _ image: CGImage?) {
            guard let image else { return print("MEASURE \(step): nil") }
            print("MEASURE \(step): edge \(TestImage.pixel(x: 2, y: 2, of: image)) centre \(TestImage.pixel(x: 200, y: 200, of: image)) alpha \(image.alphaInfo.rawValue) bits \(image.bitsPerPixel) model \(image.colorSpace?.model.rawValue ?? -9) name \(image.colorSpace?.name as String? ?? "none")")
        }
        for (name, color) in [("black", UIColor.black), ("rgbBlack", UIColor(red: 0, green: 0, blue: 0, alpha: 1)), ("dark", UIColor(red: 0.1, green: 0.1, blue: 0.12, alpha: 1)), ("red", .red)] {
            let png = TestImage.cutOutDisc(size: 400, color: color)
            describe("\(name) png via UIImage", UIImage(data: png)?.cgImage)
            let decoded = try #require(ImageCoding.decode(png, maxPixels: 3000))
            describe("\(name) decoded", decoded)
            for quality in [0.8, 1.0] {
                let heic = try #require(ImageCoding.encode(decoded, quality: quality))
                print("MEASURE \(name) heic \(quality) bytes \(heic.count) hasAlpha \(TestImage.properties(of: heic)[kCGImagePropertyHasAlpha] ?? "missing")")
                describe("\(name) heic \(quality) via UIImage", UIImage(data: heic)?.cgImage)
                describe("\(name) heic \(quality) via decode", ImageCoding.decode(heic, maxPixels: 3000))
            }
        }
    }
}
