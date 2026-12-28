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
        #expect(WallSort.newest.sort(records).map(\.title) == ["New", "Middle", "Old"])
    }

    @Test func artistsIgnoreTheAndCase() {
        let records = [
            record("Z", by: "Cream"), record("Y", by: "abba"), record("Help!", by: "The Beatles"),
            record("Abbey Road", by: "The Beatles"), record("X", by: "Theo Parrish"),
        ]
        #expect(WallSort.artist.sort(records).map(\.title) == ["Y", "Abbey Road", "Help!", "Z", "X"])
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
        #expect(WallSort.color.sort(records).map(\.title) == ["A", "B"])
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
        #expect(WallSort.color.sort([none, blue, red]).map(\.title) == ["C", "B", "A"])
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

    // Temporary: prints small pictures of the wall, to check how it looks.
    @Test func photographTheWall() async throws {
        let library = try await SampleLibrary(recordCount: 60)
        let context = library.container.mainContext
        let names = [("Night Ferry", "The Harbour Lights"), ("Slow Machines", "Otto Vale"), ("The Rise and Fall of a Glass Orchard", "Ines Moreau and the Wolves"), ("Concrete Garden", "Block Nine")]
        for (index, name) in names.enumerated() { context.insert(record(name.0, by: name.1, added: 9e9 - Double(index))) }
        try context.save()
        let empty = try ModelContainer(for: Record.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true, cloudKitDatabase: .none))
        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)

        for (name, container, sort, columns, style, size) in [
            ("dark-newest", library.container, "newest", 3, UIUserInterfaceStyle.dark, DynamicTypeSize.large),
            ("light-colour", library.container, "color", 3, .light, .large),
            ("dark-newest-4", library.container, "newest", 4, .dark, .xLarge),
            ("light-largetext", library.container, "newest", 2, .light, .accessibility3),
            ("light-empty", empty, "newest", 3, .light, .large),
        ] {
            UserDefaults.standard.set(sort, forKey: "wallSort")
            UserDefaults.standard.set(columns, forKey: "wallColumns")
            let window = UIWindow(windowScene: scene)
            window.overrideUserInterfaceStyle = style
            window.rootViewController = UIHostingController(rootView: LibraryView()
                .dynamicTypeSize(size).modelContainer(container).environment(\.thumbnails, library.thumbnails))
            window.makeKeyAndVisible()
            try await Task.sleep(for: .seconds(3))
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
        UserDefaults.standard.removeObject(forKey: "wallSort")
        UserDefaults.standard.removeObject(forKey: "wallColumns")
    }
}
