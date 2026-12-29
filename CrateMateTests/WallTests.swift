import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
struct WallTests {
    private func record(_ title: String, by artist: String = "", added: Double = 0) -> Record {
        let record = Record(title: title, artist: artist)
        record.dateAdded = Date(timeIntervalSince1970: added)
        return record
    }

    private func mainColor(_ color: UIColor) async throws -> MainColor {
        try #require(await StoredImage(compressing: TestImage.jpeg(width: 300, height: 300, color: color)).mainColor)
    }

    @Test func newestComesFirst() {
        let records = [record("Old", added: 1), record("New", added: 3), record("Middle", added: 2)]
        #expect(LibrarySort.newest.sort(records).map(\.title) == ["New", "Middle", "Old"])
    }

    @Test func artistsIgnoreTheAndCase() {
        let records = [
            record("Z", by: "Cream"), record("Y", by: "abba"), record("Help!", by: "The Beatles"),
            record("Abbey Road", by: "The Beatles"), record("X", by: "Theo Parrish"),
        ]
        #expect(LibrarySort.artist.sort(records).map(\.title) == ["Y", "Abbey Road", "Help!", "Z", "X"])
    }

    @Test func coloursRunThroughTheRainbowThenGreys() throws {
        let container = try ModelContainer(
            for: Record.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        )
        let positions = [0xE01030, 0xE03010, 0xF0D020, 0x20A040, 0x2040C0, 0xE060C0, 0x101010, 0xF0F0F0]
            .map { MainColor(rawValue: $0).sortPosition }
        #expect(positions == positions.sorted())

        let titles = ["B", "A"]
        for title in titles { container.mainContext.insert(record(title)) }
        let records = try container.mainContext.fetch(FetchDescriptor<Record>())
        #expect(LibrarySort.color.sort(records).map(\.title) == ["A", "B"])
    }

    @Test func recordsWithoutACoverGoLast() async throws {
        let container = try ModelContainer(
            for: Record.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        )
        let none = record("A"), blue = record("B"), red = record("C")
        for record in [none, blue, red] { container.mainContext.insert(record) }
        for (record, color) in [(blue, UIColor.blue), (red, UIColor.red)] {
            let image = try await StoredImage(compressing: TestImage.jpeg(width: 100, height: 100, color: color))
            record.photos = [Photo(subject: .front, image: image)]
        }
        #expect(LibrarySort.color.sort([none, blue, red]).map(\.title) == ["C", "B", "A"])
    }

    @Test func mainColorIsTheMostCommonOne() async throws {
        let red = try await mainColor(.red)
        #expect(red.red > 245 && red.green < 10 && red.blue < 10)

        // The transparent corners don't count.
        let disc = try await StoredImage(compressing: TestImage.cutOutDisc(size: 400, color: .blue))
        let blue = try #require(disc.mainColor)
        #expect(blue.blue > 245 && blue.red < 10)
    }

    @Test func textIsReadableOnEveryColour() {
        #expect(MainColor(rawValue: 0xFFFFFF).ink == .black)
        #expect(MainColor(rawValue: 0xF2B632).ink == .black)
        #expect(MainColor(rawValue: 0x0F3D5C).ink == .white)
    }

    @Test(arguments: ["SofiaSansCondensed-ExtraBold", "SofiaSans-Bold", "SofiaSans-Medium"])
    func fontsAreInTheApp(name: String) {
        #expect(UIFont(name: name, size: 12) != nil)
    }
}
