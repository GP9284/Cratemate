import Foundation
import SwiftData
import Testing
@testable import CrateMate

/// Each test gets its own library on disk, because closing and reopening it is part of what's tested.
@MainActor
final class LibraryStoreTests {
    private let folder = URL.temporaryDirectory.appending(path: "CrateMateTests-\(UUID().uuidString)")
    private var url: URL { folder.appending(path: "library.store") }

    init() throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }

    deinit {
        try? FileManager.default.removeItem(at: folder)
    }

    /// Opens the library, saves any changes made to it, and closes it again.
    private func withLibrary(_ body: (ModelContext) throws -> Void) throws {
        let container = try LibraryStore.open(at: url)
        let context = ModelContext(container)
        try body(context)
        try context.save()
    }

    private func onlyRecord(in context: ModelContext) throws -> Record {
        let records = try context.fetch(FetchDescriptor<Record>())
        try #require(records.count == 1)
        return records[0]
    }

    @Test func recordKeepsEveryDetailAfterRelaunch() async throws {
        let checkedAt = Date(timeIntervalSince1970: 1_000_000)
        let valuation = Valuation(amount: Decimal(string: "24.99")!, currencyCode: "GBP", source: .user, checkedAt: checkedAt)
        let image = try await StoredImage(compressing: TestImage.jpeg(width: 2000, height: 2000))

        try withLibrary { context in
            let record = Record(title: "Blue Lines", artist: "Massive Attack")
            record.year = 1991
            record.label = "Wild Bunch"
            record.catalogueNumber = "WBRLP 1"
            record.format = "LP"
            record.genres = ["Electronic", "Trip Hop"]
            record.notes = "Birthday present"
            record.barcode = "0012345678905"
            record.sleeveCondition = .generic
            record.mediaCondition = .nearMint
            record.rating = .five
            record.valuation = valuation
            record.discogsReleaseID = 1
            record.discogsInstanceID = 2
            record.discCount = 2
            context.insert(record)
            record.photos?.append(Photo(subject: .disc, image: image, order: 3, discSide: "A", dateTaken: checkedAt))
        }

        try withLibrary { context in
            let record = try onlyRecord(in: context)
            #expect(record.title == "Blue Lines")
            #expect(record.artist == "Massive Attack")
            #expect(record.year == 1991)
            #expect(record.label == "Wild Bunch")
            #expect(record.catalogueNumber == "WBRLP 1")
            #expect(record.format == "LP")
            #expect(record.genres == ["Electronic", "Trip Hop"])
            #expect(record.notes == "Birthday present")
            #expect(record.barcode == "0012345678905")
            #expect(record.sleeveCondition == .generic)
            #expect(record.mediaCondition == .nearMint)
            #expect(record.rating == .five)
            #expect(record.valuation == valuation)
            #expect(record.discogsReleaseID == 1)
            #expect(record.discogsInstanceID == 2)
            #expect(record.discCount == 2)

            let photo = try #require(record.photos?.first)
            #expect(photo.subject == .disc)
            #expect(photo.discSide == "A")
            #expect(photo.order == 3)
            #expect(photo.dateTaken == checkedAt)
            #expect(photo.imageData == image.data)
            #expect(photo.imageID != nil)
        }
    }

    @Test func recordCanBeEditedAndDetailsCleared() throws {
        try withLibrary { context in
            let record = Record(title: "Dumy", artist: "Portishead")
            record.rating = .one
            record.valuation = Valuation(amount: 10, currencyCode: "GBP", source: .discogs, checkedAt: .now)
            context.insert(record)
        }
        try withLibrary { context in
            let record = try onlyRecord(in: context)
            record.title = "Dummy"
            record.rating = nil
            record.valuation = nil
        }
        try withLibrary { context in
            let record = try onlyRecord(in: context)
            #expect(record.title == "Dummy")
            #expect(record.rating == nil)
            #expect(record.valuation == nil)
            #expect(record.valueAmount == nil)
        }
    }

    @Test func twoCopiesOfTheSameReleaseCanBeStored() throws {
        try withLibrary { context in
            for _ in 1...2 {
                let record = Record(title: "Homogenic", artist: "Björk")
                record.discogsReleaseID = 42
                context.insert(record)
            }
        }
        try withLibrary { context in
            let count = try context.fetchCount(FetchDescriptor<Record>())
            #expect(count == 2)
        }
    }

    @Test func deletingARecordRemovesItsPhotosAndKeepsItsCrates() throws {
        try withLibrary { context in
            let record = Record(title: "Mezzanine", artist: "Massive Attack")
            let other = Record(title: "Maxinquaye", artist: "Tricky")
            let crate = Crate(name: "Bristol")
            context.insert(record)
            context.insert(other)
            context.insert(crate)
            record.photos = [Photo(subject: .front, image: nil), Photo(subject: .back, image: nil)]
            other.photos = [Photo(subject: .front, image: nil)]
            crate.records = [record, other]
        }
        try withLibrary { context in
            let photoCount = try context.fetchCount(FetchDescriptor<Photo>())
            #expect(photoCount == 3)
            let records = try context.fetch(FetchDescriptor<Record>())
            context.delete(try #require(records.first { $0.title == "Mezzanine" }))
        }
        try withLibrary { context in
            let record = try onlyRecord(in: context)
            #expect(record.title == "Maxinquaye")
            let photoCount = try context.fetchCount(FetchDescriptor<Photo>())
            #expect(photoCount == 1)
            let crate = try #require(context.fetch(FetchDescriptor<Crate>()).first)
            #expect(crate.records?.map(\.title) == ["Maxinquaye"])
        }
    }

    @Test func deletingACrateKeepsItsRecordsAndOtherCrates() throws {
        try withLibrary { context in
            let record = Record(title: "Endtroducing.....", artist: "DJ Shadow")
            context.insert(record)
            for (order, name) in ["Hip hop", "Favourites"].enumerated() {
                let crate = Crate(name: name, order: order)
                context.insert(crate)
                crate.records?.append(record)
            }
        }
        try withLibrary { context in
            let record = try onlyRecord(in: context)
            #expect(record.crates?.count == 2)
            let crates = try context.fetch(FetchDescriptor<Crate>())
            context.delete(try #require(crates.first { $0.name == "Hip hop" }))
        }
        try withLibrary { context in
            let record = try onlyRecord(in: context)
            #expect(record.crates?.map(\.name) == ["Favourites"])
        }
    }

    @Test func unrecognisedValuesAreKept() throws {
        try withLibrary { context in
            let record = Record(title: "Untrue", artist: "Burial")
            record.mediaConditionCode = "from a newer version"
            context.insert(record)
        }
        try withLibrary { context in
            let record = try onlyRecord(in: context)
            #expect(record.mediaCondition == nil)
            #expect(record.mediaConditionCode == "from a newer version")
        }
    }
}
