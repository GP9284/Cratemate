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

    /// Black is saved as greyscale and red as colour, which are compressed differently.
    @Test(arguments: [UIColor.black, .red])
    func transparentBackgroundsAreKept(color: UIColor) async throws {
        let image = try decode(await StoredImage(compressing: TestImage.cutOutDisc(size: 400, color: color)))
        #expect(TestImage.pixel(x: 2, y: 2, of: image)[3] < 10)
        #expect(TestImage.pixel(x: 200, y: 200, of: image)[3] > 245)
    }

    @Test func filesThatAreNotImagesAreRejected() async {
        await #expect(throws: StoredImage.Failure.unreadable) {
            try await StoredImage(compressing: Data("not an image".utf8))
        }
    }
}
