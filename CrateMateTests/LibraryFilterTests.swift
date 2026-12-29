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

    // Temporary: prints small pictures of the library, to check how it looks.
    @Test func photographTheLibrary() async throws {
        let library = try await SampleLibrary(recordCount: 60)
        let context = library.container.mainContext
        let names = [("Night Ferry", "The Harbour Lights"), ("Slow Machines", "Otto Vale"), ("The Rise and Fall of a Glass Orchard", "Ines Moreau and the Wolves"), ("Concrete Garden", "Block Nine"), ("Low Tide Radio", "Marlow Keys"), ("Paper Tigers", "June"), ("Halfway Moon", "The Quiet Hours")]
        for (index, name) in names.enumerated() {
            let record = Record(title: name.0, artist: name.1)
            record.year = 1970 + index
            record.dateAdded = Date(timeIntervalSince1970: 9e9 - Double(index))
            context.insert(record)
        }
        try context.save()
        let sorted = LibrarySort.newest.sort(try context.fetch(FetchDescriptor<Record>()))
        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        let defaults = UserDefaults.standard
        defaults.set("newest", forKey: "librarySort")

        func photograph(_ name: String, _ view: some View, _ style: UIUserInterfaceStyle, _ size: DynamicTypeSize = .large) async throws {
            let window = UIWindow(windowScene: scene)
            window.overrideUserInterfaceStyle = style
            window.rootViewController = UIHostingController(rootView: view
                .dynamicTypeSize(size).modelContainer(library.container).environment(\.thumbnails, library.thumbnails))
            window.makeKeyAndVisible()
            try await Task.sleep(for: .seconds(4))
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            let data = UIGraphicsImageRenderer(bounds: window.bounds, format: format).jpegData(withCompressionQuality: 0.6) { _ in
                window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
            }.base64EncodedString()
            var index = 0, rest = Substring(data)
            while !rest.isEmpty {
                print("PHOTO \(name) \(index) \(rest.prefix(2000)) END")
                rest = rest.dropFirst(2000)
                index += 1
            }
            window.isHidden = true
        }

        for (index, record) in sorted.enumerated() {
            record.genres = [["Jazz", "Folk", "Soul"][index % 3]]
            record.format = "LP"
        }
        try context.save()
        let favourites = try #require(try Crate.add(named: "Saturday night party set", in: context))
        for record in sorted.prefix(9) { try favourites.setContains(true, record, in: context) }
        defaults.set("crate", forKey: "libraryMode")
        try await photograph("1-none", LibraryView(filter: LibraryFilter(search: "zebra")), .light)
        try await photograph("2-nonecrate", LibraryView(crateID: favourites.persistentModelID, filter: LibraryFilter(search: "zebra")), .dark, .accessibility3)
        defaults.set("wall", forKey: "libraryMode")
        defaults.set("year", forKey: "librarySort")
        try await photograph("3-nonefilter", LibraryView(filter: LibraryFilter(genre: "Folk", decade: 1990)), .light)
        func missing() -> Int { sorted.compactMap { $0.cover?.imageID }.filter { library.thumbnails.cachedThumbnail(for: $0) == nil }.count }
        print("COVERS before \(missing())")
        try await photograph("4-wall4s", LibraryView(filter: LibraryFilter(genre: "Folk")), .light)
        print("COVERS after 4s \(missing())")
        try await photograph("5-wall8s", LibraryView(filter: LibraryFilter(genre: "Folk")).task { try? await Task.sleep(for: .seconds(1)) }, .light)
        print("COVERS after 8s \(missing())")
        try await photograph("6-wall12s", LibraryView(filter: LibraryFilter(genre: "Folk")), .light)
        print("COVERS after 12s \(missing())")
        for key in ["libraryMode", "librarySort"] { defaults.removeObject(forKey: key) }
    }
}
