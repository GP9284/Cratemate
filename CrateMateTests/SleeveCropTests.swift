import SwiftUI
import Testing
@testable import CrateMate

struct SleeveCropTests {
    /// A sleeve seen a little from one side, about square.
    private static let tilted = [
        CGPoint(x: 0.12, y: 0.23), CGPoint(x: 0.86, y: 0.21), CGPoint(x: 0.91, y: 0.77), CGPoint(x: 0.09, y: 0.75),
    ]

    private func photo(_ data: Data) throws -> CGImage {
        try #require(ImageCoding.decode(data, maxPixels: 1500))
    }

    /// Whether every corner is where it should be, give or take 2% of the photo.
    private func expect(_ found: Corners?, at corners: [CGPoint], sourceLocation: SourceLocation = #_sourceLocation) {
        guard let found else {
            Issue.record("No sleeve was found", sourceLocation: sourceLocation)
            return
        }
        for (point, expected) in zip(found.points, corners) {
            #expect(
                abs(point.x - expected.x) < 0.02 && abs(point.y - expected.y) < 0.02,
                "Found \(found.points)", sourceLocation: sourceLocation
            )
        }
    }

    @Test func findsATiltedSleeve() throws {
        let image = try photo(TestImage.sleeve(Self.tilted))
        expect(SleeveCrop.find(in: image, isSquare: true), at: Self.tilted)
    }

    @Test func artworkOnTheSleeveIsNotTakenForTheSleeve() throws {
        let image = try photo(TestImage.sleeve(Self.tilted) { context in
            context.setFillColor(UIColor.white.cgColor)
            context.fill(CGRect(x: 450, y: 650, width: 600, height: 700))
        })
        expect(SleeveCrop.find(in: image, isSquare: true), at: Self.tilted)
    }

    @Test func anOpenGatefoldKeepsItsWideShape() throws {
        let corners = [
            CGPoint(x: 0.06, y: 0.34), CGPoint(x: 0.94, y: 0.34), CGPoint(x: 0.94, y: 0.67), CGPoint(x: 0.06, y: 0.67),
        ]
        let image = try photo(TestImage.sleeve(corners))
        let found = try #require(SleeveCrop.find(in: image, isSquare: false))
        expect(found, at: corners)
        let flat = try #require(SleeveCrop.flatten(image, to: found, isSquare: false, maxPixels: 3000))
        #expect(abs(Double(flat.width) / Double(flat.height) - 2) < 0.08)
    }

    @Test func nothingIsFoundWhereThereIsNoSleeve() throws {
        let image = try photo(TestImage.jpeg(width: 1500, height: 2000, color: .darkGray))
        #expect(SleeveCrop.find(in: image, isSquare: true) == nil)
    }

    /// Drawn versions of the awkward cases. Real floors and lights need trying on a phone.
    @Test func findsADarkSleeveOnADarkSurface() throws {
        let image = try photo(TestImage.sleeve(Self.tilted, color: UIColor(white: 0.16, alpha: 1), on: UIColor(white: 0.06, alpha: 1)))
        expect(SleeveCrop.find(in: image, isSquare: true), at: Self.tilted)
    }

    @Test func findsAWhiteSleeveOnAPaleSurface() throws {
        let image = try photo(TestImage.sleeve(Self.tilted, color: UIColor(white: 0.98, alpha: 1), on: UIColor(white: 0.82, alpha: 1)))
        expect(SleeveCrop.find(in: image, isSquare: true), at: Self.tilted)
    }

    @Test func findsASleeveWithGlareAcrossIt() throws {
        let image = try photo(TestImage.sleeve(Self.tilted) { context in
            let colors = [UIColor.white.cgColor, UIColor.white.withAlphaComponent(0).cgColor] as CFArray
            let gradient = CGGradient(colorsSpace: nil, colors: colors, locations: [0, 1])!
            let centre = CGPoint(x: 1050, y: 800)
            context.drawRadialGradient(gradient, startCenter: centre, startRadius: 0, endCenter: centre, endRadius: 500, options: [])
        })
        expect(SleeveCrop.find(in: image, isSquare: true), at: Self.tilted)
    }

    @Test func findsASleeveWithWornCorners() throws {
        let image = try photo(TestImage.sleeve(Self.tilted, worn: 45))
        expect(SleeveCrop.find(in: image, isSquare: true), at: Self.tilted)
    }

    @Test func flatteningLeavesNoneOfTheSurface() async throws {
        let original = TestImage.sleeve(Self.tilted, color: .red, on: .green) { context in
            // Marks the top left, to show the result is the right way round.
            context.setFillColor(UIColor.blue.cgColor)
            context.fill(CGRect(x: 250, y: 520, width: 220, height: 220))
        }
        let cut = try await StoredImage.cutOut(original, isSquare: true, guide: 0.86)
        #expect(cut.wasFound)
        let picture = try #require(ImageCoding.decode(cut.image.data, maxPixels: StoredImage.maxPixels))
        #expect(picture.width == picture.height)
        let side = picture.width
        for (x, y) in [(2, 2), (side - 3, 2), (2, side - 3), (side - 3, side - 3), (side / 2, 2), (2, side / 2)] {
            let pixel = TestImage.pixel(x: x, y: y, of: picture)
            #expect(pixel[1] < 90, "Surface at \(x), \(y): \(pixel)")
        }
        let marked = TestImage.pixel(x: side / 6, y: side / 6, of: picture)
        #expect(marked[2] > 180 && marked[0] < 90, "Top left: \(marked)")
    }

    @Test func withNoEdgesAnInsidePhotoIsKeptWhole() async throws {
        let cut = try await StoredImage.cutOut(TestImage.jpeg(width: 1200, height: 800), isSquare: false, guide: 0.86)
        #expect(!cut.wasFound && cut.corners == .whole)
        let picture = try #require(ImageCoding.decode(cut.image.data, maxPixels: StoredImage.maxPixels))
        #expect(picture.width == 1200 && picture.height == 800)
    }

    /// A photo from the library wasn't framed with the guide, so nothing is trimmed or stretched.
    @Test func aPhotoThatIsNotCutKeepsItsShape() async throws {
        let original = TestImage.jpeg(width: 1200, height: 800)
        let guessed = try await StoredImage.cutOut(original, isSquare: true, guide: nil)
        #expect(!guessed.wasFound && guessed.corners == .whole)
        let byHand = try await StoredImage(cutting: original, to: .whole, isSquare: true)
        for image in [guessed.image, byHand] {
            let picture = try #require(ImageCoding.decode(image.data, maxPixels: StoredImage.maxPixels))
            #expect(picture.width == 1200 && picture.height == 800)
        }
    }

    @Test func cuttingByHandUsesTheChosenCorners() async throws {
        let original = TestImage.jpeg(width: 1000, height: 800)
        let half = Corners(.zero, CGPoint(x: 0.5, y: 0), CGPoint(x: 0.5, y: 1), CGPoint(x: 0, y: 1))
        let image = try await StoredImage(cutting: original, to: half, isSquare: false)
        let picture = try #require(ImageCoding.decode(image.data, maxPixels: StoredImage.maxPixels))
        #expect(picture.width == 500 && picture.height == 800)
    }

    @Test func cornersAreOrderedAndChecked() {
        let a = CGPoint(x: 0.1, y: 0.1), b = CGPoint(x: 0.9, y: 0.1), c = CGPoint(x: 0.9, y: 0.9), d = CGPoint(x: 0.1, y: 0.9)
        #expect(Corners(unordered: [c, a, d, b]).points == [a, b, c, d])
        #expect(Corners(a, b, c, d).isUsable)
        #expect(abs(Corners(a, b, c, d).area - 0.64) < 0.001)
        // Sides that cross, and a corner pushed in.
        #expect(!Corners(a, c, b, d).isUsable)
        #expect(!Corners(a, b, CGPoint(x: 0.3, y: 0.3), d).isUsable)
        #expect(Corners(a, b, c, d).contains(CGPoint(x: 0.5, y: 0.5)))
        #expect(!Corners(a, b, c, d).contains(CGPoint(x: 0.95, y: 0.5)))

        var moved = Corners.whole
        moved.move(2, to: CGPoint(x: 1.4, y: -0.2))
        #expect(moved.points[2] == CGPoint(x: 1, y: 0))
        #expect(Corners.square(1, aspect: 2).points[0] == CGPoint(x: 0.25, y: 0))
    }

    @MainActor
    @Test func theEditorLeavesRoomAroundThePhoto() {
        let frame = CornerEditor.frame(of: CGSize(width: 3000, height: 4000), in: CGSize(width: 400, height: 900))
        #expect(frame.width == 352 && frame.minX == 24 && frame.midY == 450)
    }
}
