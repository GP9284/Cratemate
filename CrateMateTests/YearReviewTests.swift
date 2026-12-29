import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
struct YearReviewTests {
    private let container: ModelContainer
    private var context: ModelContext { container.mainContext }
    private let calendar: Calendar

    init() throws {
        container = try ScreenLibrary.make()
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Europe/London")!
        self.calendar = calendar
    }

    private func date(_ year: Int, _ month: Int, _ day: Int, hour: Int = 12, minute: Int = 0) -> Date {
        calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute))!
    }

    private func addRecord(
        _ title: String, artist: String = "Portishead", genres: [String] = [], added: Date? = nil
    ) -> Record {
        let record = Record(title: title, artist: artist)
        record.genres = genres
        record.dateAdded = added ?? date(2020, 1, 1)
        context.insert(record)
        return record
    }

    private func play(_ record: Record, _ sides: Set<String> = ["A", "B"], on date: Date) throws {
        try record.logPlay(of: sides, on: date, in: context)
    }

    private func review(_ year: Int = 2025) throws -> YearReview {
        try context.save()
        return YearReview(
            year: year, plays: try context.fetch(FetchDescriptor<Play>()),
            records: try context.fetch(FetchDescriptor<Record>()), calendar: calendar
        )
    }

    /// Each card as a few words, to compare.
    private func summary(_ review: YearReview) -> [String] {
        review.cards.map { card in
            switch card {
            case .totals(let plays, let sides, let records, _): "totals \(plays) \(sides) \(records)"
            case .topRecord(let played): "record \(played.title) \(played.count)"
            case .topArtist(let artist): "artist \(artist.name) \(artist.count)"
            case .topGenre(let genre): "genre \(genre.name) \(genre.count)"
            case .topSide(let side): "side \(side.record.title) \(side.side) \(side.count)"
            case .oneSided(let sides, let count): "oneSided \(count) \(sides.map { $0.record.title + $0.side })"
            case .busiestMonth(let month, let plays): "month \(calendar.component(.month, from: month)) \(plays)"
            case .streak(let streak): "streak \(streak.days) from \(calendar.component(.day, from: streak.first))"
            case .added(let count, let top): "added \(count) \(top.map(\.title))"
            case .unplayed(let count, let records): "unplayed \(count) \(records.map(\.title))"
            }
        }
    }

    @Test func aFullYear() throws {
        let dummy = addRecord("Dummy", genres: ["Trip Hop"])
        let third = addRecord("Third", genres: ["trip hop", "Rock"])
        let blue = addRecord("Blue Lines", artist: "Massive Attack", added: date(2025, 2, 1))
        _ = addRecord("Mezzanine", artist: "Massive Attack")
        for day in [1, 2, 3] { try play(dummy, ["B"], on: date(2025, 3, day)) }
        try play(third, on: date(2025, 3, 10))
        try play(blue, on: date(2025, 6, 1))
        // Another year's plays don't count.
        try play(dummy, on: date(2024, 6, 1))

        #expect(summary(try review()) == [
            "totals 5 7 3",
            "record Dummy 3",
            "artist Portishead 4",
            "genre Trip Hop 4",
            "side Dummy B 3",
            "oneSided 1 [\"DummyB\"]",
            "month 3 4",
            "streak 3 from 1",
            "added 1 [\"Blue Lines\"]",
            "unplayed 1 [\"Mezzanine\"]",
        ])
    }

    @Test func aYearWithOnePlayOnlyHasWhatMakesSense() throws {
        let record = addRecord("Dummy", genres: ["Trip Hop"])
        try play(record, on: date(2025, 5, 5))
        #expect(summary(try review()) == ["totals 1 2 1"])
    }

    @Test func aYearWithoutPlaysIsEmpty() throws {
        let record = addRecord("Dummy")
        try play(record, on: date(2024, 5, 5))
        #expect(try review().cards.isEmpty)
    }

    @Test func tiesGoToTheLatestThenTheName() throws {
        let b = addRecord("B", artist: "Two"), a = addRecord("A", artist: "One")
        let late = addRecord("Late", artist: "Three")
        for record in [b, a] {
            try play(record, ["A"], on: date(2025, 1, 1))
            try play(record, ["A"], on: date(2025, 1, 5))
        }
        #expect(summary(try review()).contains("record A 2"))
        #expect(summary(try review()).contains("artist One 2"))
        #expect(summary(try review()).contains("side A A 2"))

        try play(late, ["A"], on: date(2025, 1, 1))
        try play(late, ["A"], on: date(2025, 2, 1))
        let cards = summary(try review())
        #expect(cards.contains("record Late 2"))
        #expect(cards.contains("artist Three 2"))
    }

    @Test func newYearFollowsLocalTime() throws {
        let record = addRecord("Dummy")
        // New York is five hours behind, so this is already 2026 in London.
        var newYork = calendar
        newYork.timeZone = TimeZone(identifier: "America/New_York")!
        let late = newYork.date(from: DateComponents(year: 2025, month: 12, day: 31, hour: 23, minute: 30))!
        try play(record, on: late)
        try context.save()
        let plays = try context.fetch(FetchDescriptor<Play>())
        #expect(YearReview.years(of: plays, calendar: newYork) == [2025])
        #expect(YearReview.years(of: plays, calendar: calendar) == [2026])
        #expect(YearReview(year: 2025, plays: plays, records: [], calendar: newYork).cards.count == 1)
        #expect(YearReview(year: 2025, plays: plays, records: [], calendar: calendar).cards.isEmpty)
    }

    @Test func aRunOfDaysCrossesMonthsAndClockChanges() throws {
        let record = addRecord("Dummy")
        // The clocks go forward in London on 30 March 2025.
        for when in [date(2025, 3, 29, hour: 23), date(2025, 3, 30, hour: 0, minute: 30), date(2025, 3, 31), date(2025, 4, 1, hour: 0)] {
            try play(record, on: when)
        }
        #expect(summary(try review()).contains("streak 4 from 29"))
    }

    @Test func deletedRecordsStillCountAndLaterOnesAreNotMissed() throws {
        let sold = addRecord("Sold")
        try play(sold, on: date(2025, 1, 1))
        try play(sold, on: date(2025, 4, 1))
        try sold.deleteFromLibrary(in: context)
        _ = addRecord("Bought later", added: date(2026, 1, 1))

        let cards = summary(try review())
        #expect(cards.contains("record Sold 2"))
        #expect(!cards.contains { $0.hasPrefix("unplayed") || $0.hasPrefix("added") })
    }

    @Test func offeredOnlyInDecember() {
        #expect(YearReview.offeredYear(on: date(2025, 11, 30, hour: 23), calendar: calendar) == nil)
        #expect(YearReview.offeredYear(on: date(2025, 12, 1, hour: 0), calendar: calendar) == 2025)
        #expect(YearReview.offeredYear(on: date(2026, 1, 1, hour: 0), calendar: calendar) == nil)
    }

    @Test func everyCardMakesAPicture() throws {
        let record = addRecord("Dummy", genres: ["Trip Hop"], added: date(2025, 1, 1))
        _ = addRecord("Third")
        for day in 1...3 { try play(record, ["A"], on: date(2025, 2, day)) }
        try play(record, ["A"], on: date(2025, 3, 1))
        let cards = try review().cards
        #expect(cards.count == 10)
        for card in cards {
            let picture = try #require(YearReviewCard(card: card, year: 2025, isSoFar: false, covers: [:]).picture())
            #expect(picture.size == YearReviewCard.pictureSize)
        }
    }
}
