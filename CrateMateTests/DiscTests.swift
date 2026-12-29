import SwiftUI
import Testing
@testable import CrateMate

struct DiscTests {
    private func photo(_ data: Data) throws -> CGImage {
        try #require(ImageCoding.decode(data, maxPixels: 1500))
    }

    /// Whether the circle found is where the disc is, give or take 2% of the photo.
    private func expect(
        _ found: DiscShape?, centre: CGPoint = CGPoint(x: 0.5, y: 0.5), radius: Double = 0.38,
        sourceLocation: SourceLocation = #_sourceLocation
    ) {
        guard let found else {
            Issue.record("No disc was found", sourceLocation: sourceLocation)
            return
        }
        #expect(
            abs(found.centre.x - centre.x) < 0.02 && abs(found.centre.y - centre.y) < 0.02
                && abs(found.radius - radius) < 0.015,
            "Found \(found)", sourceLocation: sourceLocation
        )
    }

    @Test func findsABlackDiscOnAPaleSurface() throws {
        let image = try photo(TestImage.disc(centre: CGPoint(x: 0.47, y: 0.53)))
        let clock = ContinuousClock()
        var found: DiscShape?
        let time = clock.measure { found = DiscFinder.find(in: image) }
        print("Finding a disc took \(time)")
        expect(found, centre: CGPoint(x: 0.47, y: 0.53))
        #expect((found?.squash ?? 0) > 0.96)
    }

    @Test func findsADiscSeenAtAnAngle() throws {
        let found = DiscFinder.find(in: try photo(TestImage.disc(squash: 0.88, angle: 0.6)))
        expect(found)
        let disc = try #require(found)
        #expect(abs(disc.squash - 0.88) < 0.04, "Squash \(disc.squash)")
        #expect(abs(disc.angle - 0.6) < 0.2, "Angle \(disc.angle)")
    }

    /// Drawn versions of the awkward cases. Real surfaces and lamps need trying on a phone.
    @Test func findsADarkDiscOnADarkSurface() throws {
        let image = try photo(TestImage.disc(color: UIColor(white: 0.04, alpha: 1), on: UIColor(white: 0.17, alpha: 1)))
        expect(DiscFinder.find(in: image))
    }

    @Test func findsAPaleDiscOnAPaleSurface() throws {
        let image = try photo(TestImage.disc(color: UIColor(white: 0.9, alpha: 1), on: UIColor(white: 0.78, alpha: 1)))
        expect(DiscFinder.find(in: image))
    }

    @Test func findsAPictureDiscWithGlareOnIt() throws {
        let image = try photo(TestImage.disc(color: .systemTeal, on: .brown) { context in
            context.setFillColor(UIColor.systemPink.cgColor)
            context.fill(CGRect(x: 500, y: 700, width: 420, height: 300))
            let colors = [UIColor.white.cgColor, UIColor.white.withAlphaComponent(0).cgColor] as CFArray
            let gradient = CGGradient(colorsSpace: nil, colors: colors, locations: [0, 1])!
            let centre = CGPoint(x: 1000, y: 700)
            context.drawRadialGradient(gradient, startCenter: centre, startRadius: 0, endCenter: centre, endRadius: 420, options: [])
        })
        expect(DiscFinder.find(in: image))
    }

    @Test func findsAClearDiscAndASplatteredOne() throws {
        let clear = try photo(TestImage.disc(color: UIColor(white: 1, alpha: 0.2), on: .darkGray))
        expect(DiscFinder.find(in: clear))
        let splattered = try photo(TestImage.disc(color: .white, on: .darkGray) { context in
            // Dots scattered evenly over the disc, right up to its edge.
            for dot in 20..<140 {
                let angle = Double(dot) * 2.4, reach = 545 * (Double(dot) / 140).squareRoot()
                context.setFillColor((dot.isMultiple(of: 2) ? UIColor.systemRed : .systemBlue).cgColor)
                context.fillEllipse(in: CGRect(
                    x: 750 + cos(angle) * reach - 22, y: 1000 + sin(angle) * reach - 22, width: 44, height: 44
                ))
            }
        })
        expect(DiscFinder.find(in: splattered))
    }

    /// As on a 7-inch.
    @Test func aBigLabelIsNotTakenForTheDisc() throws {
        let image = try photo(TestImage.disc(label: .white, labelSize: 0.55))
        expect(DiscFinder.find(in: image))
    }

    @Test func nothingIsFoundWhereThereIsNoDisc() throws {
        #expect(DiscFinder.find(in: try photo(TestImage.jpeg(width: 1500, height: 2000, color: .brown))) == nil)
        // A square sleeve isn't a disc.
        let sleeve = TestImage.sleeve([
            CGPoint(x: 0.15, y: 0.25), CGPoint(x: 0.85, y: 0.25), CGPoint(x: 0.85, y: 0.75), CGPoint(x: 0.15, y: 0.75),
        ])
        #expect(DiscFinder.find(in: try photo(sleeve)) == nil)
    }

    @Test func theCutIsATrueCircleWithNothingBehindIt() async throws {
        let original = TestImage.disc(squash: 0.88, angle: 0.6, color: .red, on: .green, label: .blue)
        let cut = try await StoredImage.cutDisc(original, guide: 0.86)
        #expect(cut.wasFound)
        let picture = try #require(ImageCoding.decode(cut.image.data, maxPixels: StoredImage.maxPixels))
        #expect(picture.width == picture.height)
        // About as wide as the disc was in the photo.
        #expect(abs(picture.width - 1140) < 40, "\(picture.width) across")
        let side = picture.width, middle = Double(side) / 2
        for (x, y) in [(3, 3), (side - 4, 3), (3, side - 4), (side - 4, side - 4)] {
            #expect(TestImage.pixel(x: x, y: y, of: picture)[3] == 0)
        }
        // Near the edge all the way round it's the disc, not the surface, and not clear.
        for step in 0..<16 {
            let angle = Double(step) / 16 * 2 * .pi
            let pixel = TestImage.pixel(
                x: Int(middle + cos(angle) * middle * 0.95), y: Int(middle + sin(angle) * middle * 0.95), of: picture
            )
            #expect(pixel[3] > 250 && pixel[0] > 150 && pixel[1] < 100, "At \(step): \(pixel)")
        }
        // Its colours are kept.
        let label = TestImage.pixel(x: side / 2 + side / 10, y: side / 2, of: picture)
        #expect(label[2] > 180 && label[0] < 80, "Label: \(label)")
    }

    @Test func withNoEdgeTheCircleComesFromTheGuide() async throws {
        let cut = try await StoredImage.cutDisc(TestImage.jpeg(width: 1500, height: 2000, color: .brown), guide: 0.86)
        #expect(!cut.wasFound)
        #expect(cut.disc == .middle(0.86, aspect: 0.75))
        let picture = try #require(ImageCoding.decode(cut.image.data, maxPixels: StoredImage.maxPixels))
        #expect(picture.width == 1290 && picture.height == 1290)
        #expect(TestImage.pixel(x: 3, y: 3, of: picture)[3] == 0)
    }

    @Test func theCircleCanBeMovedAndSized() async throws {
        var disc = DiscShape.middle(0.8, aspect: 2)
        #expect(disc.radius == 0.2)
        disc.move(to: CGPoint(x: 1.3, y: 0.25))
        #expect(disc.centre == CGPoint(x: 1, y: 0.25))
        disc.resize(to: 9)
        #expect(disc.radius == 1.5)

        let smaller = DiscShape(centre: CGPoint(x: 0.5, y: 0.5), radius: 0.25)
        let image = try await StoredImage(cuttingDisc: TestImage.jpeg(width: 1000, height: 800), to: smaller)
        let picture = try #require(ImageCoding.decode(image.data, maxPixels: StoredImage.maxPixels))
        #expect(picture.width == 500 && picture.height == 500)
    }
}
