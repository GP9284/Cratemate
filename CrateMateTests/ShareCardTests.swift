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

    /// Temporary: prints the cards so they can be looked at. Remove before merging.
    @Test func photographSharing() async throws {
        let library = try await SampleLibrary(recordCount: 3)
        ScreenLibrary.keep(library.container)
        let context = library.container.mainContext
        let records = try context.fetch(FetchDescriptor<Record>(sortBy: [SortDescriptor(\.title)]))

        func send(_ name: String, _ image: UIImage) {
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            let fit = CGSize(width: 390, height: image.size.height * 390 / image.size.width)
            let size = CGSize(width: 390, height: 844)
            let data = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.6) { _ in
                image.draw(in: CGRect(origin: .zero, size: fit))
            }.base64EncodedString()
            var index = 0, rest = Substring(data)
            while !rest.isEmpty {
                print("PHOTO \(name) \(index) \(rest.prefix(2000)) END")
                rest = rest.dropFirst(2000)
                index += 1
            }
        }
        func photo(of record: Record) async -> UIImage? {
            guard let id = record.cover?.imageID else { return nil }
            return await library.thumbnails.largeImage(for: id)
        }
        let first = records[0]
        send("a-plain", try #require(ShareCard(record: first, options: ShareOptions(), photo: await photo(of: first)).picture()))

        let second = records[1]
        second.title = "The Rise and Fall of a Glass Orchard"
        second.artist = "Ines Moreau and the Wolves"
        second.year = 1977
        second.rating = .four
        second.valuation = Valuation(amount: 24.5, currencyCode: "GBP", source: .user, checkedAt: .now)
        second.notes = "First pressing. Bought at the Sunday market, sleeve has a split seam along the top."
        second.discogsReleaseID = 1
        send("b-everything", try #require(ShareCard(record: second, options: ShareOptions(rating: true, value: true, notes: true), photo: await photo(of: second)).picture()))

        let bare = Record(title: "No Cover Yet", artist: "June")
        context.insert(bare)
        send("c-nocover", try #require(ShareCard(record: bare, options: ShareOptions(), photo: nil).picture()))

        let disc = try await StoredImage(compressing: TestImage.cutOutDisc(size: 900))
        second.photos?.append(Photo(subject: .disc, image: disc, discSide: "A"))
        try context.save()
        let discID = try #require(second.shareablePhotos.last?.imageID)
        send("d-disc", try #require(ShareCard(record: second, options: ShareOptions(), photo: await library.thumbnails.largeImage(for: discID)).picture()))

        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        func photograph(_ name: String, _ view: some View, _ size: DynamicTypeSize = .large) async throws {
            let window = UIWindow(windowScene: scene)
            window.rootViewController = UIHostingController(rootView: view
                .dynamicTypeSize(size).modelContainer(library.container).environment(\.thumbnails, library.thumbnails))
            window.makeKeyAndVisible()
            try await Task.sleep(for: .seconds(4))
            send(name, UIGraphicsImageRenderer(bounds: window.bounds).image { _ in
                window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
            })
            window.isHidden = true
        }
        try await photograph("e-screen", ShareRecordView(record: second))
        try await photograph("f-record", RecordView(record: first) {})
        try await photograph("g-recordlarge", RecordView(record: first) {}, .accessibility3)
    }
}
