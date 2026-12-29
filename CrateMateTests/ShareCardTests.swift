import ImageIO
import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
struct ShareCardTests {
    private let container: ModelContainer
    private var context: ModelContext { container.mainContext }

    init() throws {
        container = try ScreenLibrary.make()
    }

    private func addRecord() throws -> Record {
        let record = Record(title: "Dummy", artist: "Portishead")
        record.year = 1994
        record.notes = "Signed, kept in the hall"
        record.rating = .four
        record.valuation = Valuation(amount: 25, currencyCode: "GBP", source: .user, checkedAt: .now)
        record.discogsReleaseID = 249504
        context.insert(record)
        try context.save()
        return record
    }

    @Test func nothingPersonalGoesOnTheCardUnlessChosen() throws {
        let record = try addRecord()
        let plain = ShareCard(record: record, options: ShareOptions(), photo: nil)
        #expect(plain.title == "Dummy")
        #expect(plain.artist == "Portishead")
        #expect(plain.year == 1994)
        #expect(plain.rating == nil)
        #expect(plain.value == nil)
        #expect(plain.notes == nil)
        #expect(!ShareOptions().discogsLink)

        let full = ShareCard(record: record, options: ShareOptions(rating: true, value: true, notes: true), photo: nil)
        #expect(full.rating == .four)
        #expect(full.value == record.valuation)
        #expect(full.notes == "Signed, kept in the hall")
    }

    @Test func linksToDiscogsOnlyWhenTheRecordIsLinked() throws {
        let record = try addRecord()
        #expect(record.discogsURL?.absoluteString == "https://www.discogs.com/release/249504")
        record.discogsReleaseID = nil
        #expect(record.discogsURL == nil)
    }

    @Test func photosAreOfferedFrontFirst() async throws {
        let record = try addRecord()
        let image = try await StoredImage(compressing: TestImage.jpeg(width: 100, height: 100))
        record.photos = [
            Photo(subject: .disc, image: image, discSide: "B"),
            Photo(subject: .back, image: image),
            Photo(subject: .disc, image: image, discSide: "A"),
            Photo(subject: .inside, image: nil),
            Photo(subject: .front, image: image),
        ]
        #expect(record.shareablePhotos.map(\.name) == ["Front", "Back", "Disc, side A", "Disc, side B"])
    }

    @Test func aRecordWithoutACoverStillMakesACard() throws {
        let record = try addRecord()
        let plain = try #require(ShareCard(record: record, options: ShareOptions(), photo: nil).picture())
        #expect(plain.size.width == ShareCard.width)
        #expect(plain.size.height > ShareCard.width)

        // Long notes make it taller, up to a point.
        record.notes = String(repeating: "A very long note about this record. ", count: 200)
        let long = try #require(ShareCard(record: record, options: ShareOptions(notes: true), photo: nil).picture())
        #expect(long.size.height > plain.size.height)
        #expect(long.size.height < plain.size.height + 400)
    }

    @Test func theSharedFileCarriesNoLocation() async throws {
        let record = try addRecord()
        let original = TestImage.rotatedPhotoWithLocation(width: 400, height: 300)
        let stored = try await StoredImage(compressing: original)
        let card = ShareCard(record: record, options: ShareOptions(), photo: UIImage(data: stored.data))
        let picture = try #require(card.picture())
        let file = try #require(SharedPicture(picture))

        let source = try #require(CGImageSourceCreateWithData(file.data as CFData, nil))
        #expect(CGImageSourceGetType(source) as String? == "public.jpeg")
        let properties = try #require(CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any])
        #expect(properties[kCGImagePropertyGPSDictionary] == nil)
        #expect(properties[kCGImagePropertyTIFFDictionary].flatMap { $0 as? [CFString: Any] }?[kCGImagePropertyTIFFMake] == nil)
    }
}
