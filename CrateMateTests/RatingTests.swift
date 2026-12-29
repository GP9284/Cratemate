import SwiftData
import Testing
@testable import CrateMate

@MainActor
struct RatingTests {
    private let container: ModelContainer
    private var context: ModelContext { container.mainContext }

    init() throws {
        container = try ScreenLibrary.make()
    }

    private func addRecord(_ title: String, _ rating: Rating? = nil) throws -> Record {
        let record = Record(title: title, artist: "Portishead")
        record.rating = rating
        context.insert(record)
        try context.save()
        return record
    }

    @Test func tappingTheSameStarTakesTheRatingAway() {
        #expect(Rating.tapped(.three, on: nil) == .three)
        #expect(Rating.tapped(.one, on: .five) == .one)
        #expect(Rating.tapped(.three, on: .three) == nil)
    }

    @Test func voiceOverStepsFromUnratedToFiveAndBack() {
        #expect(Rating.adjusted(nil, by: 1) == .one)
        #expect(Rating.adjusted(.four, by: 1) == .five)
        #expect(Rating.adjusted(.five, by: 1) == .five)
        #expect(Rating.adjusted(.one, by: -1) == nil)
        #expect(Rating.adjusted(nil, by: -1) == nil)
        #expect(Rating.one.name == "1 star")
        #expect(Rating.four.name == "4 stars")
    }

    @Test func aRatingIsSavedAndCanBeCleared() throws {
        let record = try addRecord("Dummy")
        /// What's really been saved.
        func saved() throws -> Rating? {
            try #require(try ModelContext(container).fetch(FetchDescriptor<Record>()).first).rating
        }
        try record.rate(.four, in: context)
        #expect(try saved() == .four)
        try record.rate(nil, in: context)
        #expect(try saved() == nil)
    }

    @Test func sortsHighestFirstWithUnratedLast() throws {
        let records = [
            try addRecord("Unrated"), try addRecord("One", .one),
            try addRecord("B five", .five), try addRecord("A five", .five),
        ]
        #expect(LibrarySort.rating.sort(records).map(\.title) == ["A five", "B five", "One", "Unrated"])
    }

    @Test func filtersByLowestRating() throws {
        let records = [try addRecord("Unrated"), try addRecord("Two", .two), try addRecord("Five", .five)]
        func titles(_ least: Rating) -> [String] {
            LibraryFilter(minimumRating: least).apply(to: records).map(\.title)
        }
        #expect(titles(.one) == ["Two", "Five"])
        #expect(titles(.three) == ["Five"])

        let filter = LibraryFilter(minimumRating: .three)
        #expect(filter.hasChoices && filter.summary == "3 stars and up")
        #expect(LibraryFilter(minimumRating: .five).summary == "5 stars")
        #expect(LibraryFilter.Choices(in: records).hasRatings)
        #expect(!LibraryFilter.Choices(in: [records[0]]).hasRatings)
    }
}
