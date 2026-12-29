import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
struct LibraryFilterTests {
    private func record(
        _ title: String, by artist: String = "", year: Int? = nil, label: String = "", number: String = "",
        format: String = "", genres: [String] = []
    ) -> Record {
        let record = Record(title: title, artist: artist)
        record.year = year
        record.label = label
        record.catalogueNumber = number
        record.format = format
        record.genres = genres
        return record
    }

    @Test(arguments: [
        ("bjork", "Debut"), ("BJÖRK", "Debut"), ("debut", "Debut"), ("one little", "Debut"), ("debut bjork", "Debut"),
        ("acdc", "Powerage"), ("ac/dc", "Powerage"), ("ac dc", "Powerage"),
        ("k50483", "Powerage"), ("K 50483", "Powerage"),
        ("dont", "Don't Stop"), ("don’t", "Don't Stop"), ("!!!", "Myth Takes"), ("  ", "all"), ("debut powerage", ""),
    ])
    func searchFinds(text: String, expected: String) {
        let records = [
            record("Debut", by: "Björk", label: "One Little Indian"),
            record("Powerage", by: "AC/DC", number: "K 50483"),
            record("Don't Stop", by: "Fleetwood Mac"),
            record("Myth Takes", by: "!!!"),
        ]
        let found = LibraryFilter(search: text).apply(to: records).map(\.title)
        #expect(found == (expected == "all" ? records.map(\.title) : expected.isEmpty ? [] : [expected]))
    }

    @Test func filtersAreCombined() {
        let records = [
            record("A", by: "Nina", year: 1965, format: "LP", genres: ["Jazz", "Soul"]),
            record("B", by: "Nina", year: 1969, format: "7-inch", genres: ["jazz"]),
            record("C", by: "Nina", year: 1970, format: "LP", genres: ["Jazz"]),
            record("D", by: "Miles", year: 1960, format: "LP", genres: ["Jazz"]),
            record("E", by: "Nina", format: "LP"),
        ]
        func titles(_ filter: LibraryFilter) -> [String] { filter.apply(to: records).map(\.title) }
        #expect(titles(LibraryFilter()) == ["A", "B", "C", "D", "E"])
        #expect(titles(LibraryFilter(genre: "Jazz")) == ["A", "B", "C", "D"])
        #expect(titles(LibraryFilter(decade: 1960)) == ["A", "B", "D"])
        #expect(titles(LibraryFilter(format: "lp")) == ["A", "C", "D", "E"])

        var all = LibraryFilter(search: "nina", genre: "Jazz", decade: 1960, format: "LP")
        #expect(titles(all) == ["A"])
        #expect(all.summary == "Jazz, 1960s, LP")
        all.clearChoices()
        #expect(all == LibraryFilter(search: "nina"))
    }

    @Test func choicesComeFromTheRecords() {
        let choices = LibraryFilter.Choices(in: [
            record("A", year: 1979, format: "LP", genres: ["Soul", "Jazz"]),
            record("B", year: 1970, format: "lp", genres: ["jazz"]),
            record("C", year: 2004),
        ])
        #expect(choices.genres == ["Jazz", "Soul"])
        #expect(choices.decades == [1970, 2000])
        #expect(choices.formats == ["LP"])
    }

    @Test func recordsSortByTitleAndYear() {
        let records = [
            record("The Wall", year: 1979), record("Abbey Road", year: 1969), record("Undated"), record("Zuma", year: 1975),
        ]
        #expect(LibrarySort.title.sort(records).map(\.title) == ["Abbey Road", "Undated", "The Wall", "Zuma"])
        #expect(LibrarySort.year.sort(records).map(\.title) == ["Abbey Road", "Zuma", "The Wall", "Undated"])
    }

    /// Each letter typed searches and sorts again.
    @Test func searchingAThousandRecordsIsQuick() throws {
        let container = try ModelContainer(
            for: Record.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        )
        for index in 0..<1000 {
            container.mainContext.insert(record("Record \(index)", by: "The Artist \(index % 90)", label: "Label", number: "CM \(index)"))
        }
        try container.mainContext.save()
        let records = try container.mainContext.fetch(FetchDescriptor<Record>())
        #expect(LibraryFilter(search: "cm99").apply(to: records).count == 11)

        // The quickest of several, as other tests run at the same time.
        let times = (0..<10).map { _ in
            ContinuousClock().measure { _ = LibrarySort.artist.sort(LibraryFilter(search: "record art").apply(to: records)) }
        }
        print("Searching and sorting 1,000 records took \(times.min()!)")
        #expect(times.min()! < .milliseconds(200))
    }
}
