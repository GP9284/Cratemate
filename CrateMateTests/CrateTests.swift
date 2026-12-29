import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
struct CrateTests {
    @Test func draggingMovesThroughTheRecords() {
        #expect(FlickDirection.down.records(for: CGSize(width: 500, height: 80)) == 1)
        #expect(FlickDirection.left.records(for: CGSize(width: -150, height: 500)) == 2)
        #expect(FlickMotion.position(from: 3, moved: -0.5, count: 10) == 2.5)
    }

    @Test func fasterFlicksGoFurtherAndStopAtTheEnds() {
        #expect(FlickMotion.landing(from: 3, moved: 1.2, count: 100) == 4)
        #expect(FlickMotion.landing(from: 3, moved: 20, count: 100) == 23)
        #expect(FlickMotion.landing(from: 3, moved: 9999, count: 100) == 99)
        #expect(FlickMotion.landing(from: 3, moved: -9999, count: 100) == 0)
        // A slow, short drag settles back.
        #expect(FlickMotion.landing(from: 3, moved: 0.3, count: 100) == 3)
    }

    @Test func coverFlowTiltsBothSidesTheSameWay() {
        /// Where a point on a 100-point cover is drawn, measured from the middle.
        func x(_ x: CGFloat, distance: Double, reduceMotion: Bool = false) -> CGFloat {
            let transform = CoverFlowStage.transform(distance: distance, side: 100, reduceMotion: reduceMotion)
            let width = x * transform.m14 + transform.m44
            return (x * transform.m11 + transform.m41) / width - 50
        }
        #expect(abs(x(0, distance: 0) + 50) < 0.001 && abs(x(100, distance: 0) - 50) < 0.001)
        #expect(abs(x(50, distance: 1) + x(50, distance: -1)) < 0.001)
        #expect(x(50, distance: 1) > 40)
        #expect(x(50, distance: 2) > x(50, distance: 1))
        // Tilted covers look narrower than flat ones.
        let tilted = x(100, distance: 1) - x(0, distance: 1)
        let flat = x(100, distance: 1, reduceMotion: true) - x(0, distance: 1, reduceMotion: true)
        #expect(tilted > 0 && tilted < flat * 0.6)
    }

    @Test(arguments: [(2, false), (3, false), (3, true), (4, true)])
    func wallRowsHoldEveryRecordOnce(columns: Int, newest: Bool) {
        let layout = WallLayout(count: 50, columns: columns, showsLargeCover: newest)
        let rows = (0..<50).map(layout.row(of:))
        #expect(rows == rows.sorted())
        for (index, row) in rows.enumerated() where index == 0 || rows[index - 1] != row {
            // Beside the large cover, the second row starts with a small one.
            if layout.hasLargeCover, row == 1 { continue }
            #expect(layout.firstIndex(inRow: row) == index)
        }
        #expect(layout.firstIndex(inRow: 999) == 49)
    }

    @Test func partlyHiddenRowsDoNotCount() {
        #expect(WallLayout.fullyVisibleRows(offset: 0, height: 650, side: 130) == 0...4)
        #expect(WallLayout.fullyVisibleRows(offset: 65, height: 650, side: 130) == 1...4)
        #expect(WallLayout.fullyVisibleRows(offset: 260, height: 650, side: 130) == 2...6)
        #expect(WallLayout.fullyVisibleRows(offset: 0, height: 50, side: 130) == 0...0)
    }

    @Test func placeFollowsTheRecordWhenTheOrderChanges() throws {
        let container = try ModelContainer(
            for: Record.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        )
        let records = ["A", "B", "C"].map { Record(title: $0, artist: "") }
        for record in records { container.mainContext.insert(record) }
        try container.mainContext.save()

        let place = LibraryPlace(recordID: records[2].persistentModelID)
        #expect(place.index(in: records) == 2)
        #expect(place.index(in: records.reversed()) == 0)
        #expect(place.index(in: Array(records.prefix(2))) == nil)
        #expect(LibraryPlace().index(in: records) == nil)
    }

    @Test func wallOpensAtYourPlaceAndFollowsScrolling() async throws {
        let container = try ModelContainer(
            for: Record.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        )
        let records = (0..<100).map { Record(title: "Record \($0)", artist: "") }
        for record in records { container.mainContext.insert(record) }
        try container.mainContext.save()
        let place = LibraryPlace(recordID: records[40].persistentModelID)

        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        let window = UIWindow(windowScene: scene)
        window.rootViewController = UIHostingController(
            rootView: WallView(records: records, sort: .artist, columns: 4, place: place) { _ in }
        )
        window.makeKeyAndVisible()
        defer { window.isHidden = true }

        let expected = window.bounds.width / 4 * 10
        try await wait { abs(top(of: window) - expected) < 2 }
        #expect(abs(top(of: window) - expected) < 2)
        #expect(place.index(in: records) == 40)

        let scrollView = try #require(findScrollView(in: window))
        // Scrolling back to the top leaves record 40 behind. The place is then a record that can be seen.
        scrollView.setContentOffset(CGPoint(x: 0, y: -scrollView.adjustedContentInset.top), animated: true)
        try await wait { top(of: window) < 1 && place.index(in: records) != 40 }
        #expect(top(of: window) < 1)
        let rowsOnScreen = Int(window.bounds.height / (window.bounds.width / 4))
        let index = try #require(place.index(in: records))
        #expect(index / 4 < rowsOnScreen)
    }

    @Test func wallKeepsYourPlaceWhenCoversChangeSize() async throws {
        let container = try ModelContainer(
            for: Record.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        )
        let records = (0..<100).map { Record(title: "Record \($0)", artist: "") }
        for record in records { container.mainContext.insert(record) }
        try container.mainContext.save()
        let place = LibraryPlace(recordID: records[40].persistentModelID)
        func wall(columns: Int) -> WallView {
            WallView(records: records, sort: .newest, columns: columns, place: place) { _ in }
        }

        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        let window = UIWindow(windowScene: scene)
        let host = UIHostingController(rootView: wall(columns: 4))
        window.rootViewController = host
        window.makeKeyAndVisible()
        defer { window.isHidden = true }
        try await wait { top(of: window) > 0 }

        for (columns, row) in [(3, 14), (2, 20)] {
            host.rootView = wall(columns: columns)
            let expected = window.bounds.width / CGFloat(columns) * CGFloat(row)
            try await wait { abs(top(of: window) - expected) < 2 }
            #expect(abs(top(of: window) - expected) < 2, "\(columns) across, at \(top(of: window))")
            #expect(place.index(in: records) == 40)
        }
    }

    private func findScrollView(in view: UIView) -> UIScrollView? {
        view as? UIScrollView ?? view.subviews.lazy.compactMap(findScrollView).first
    }

    /// How far down the wall is scrolled.
    private func top(of window: UIWindow) -> CGFloat {
        guard let scrollView = findScrollView(in: window) else { return 0 }
        return scrollView.contentOffset.y + scrollView.adjustedContentInset.top
    }

    private func wait(until condition: () -> Bool) async throws {
        for _ in 0..<50 where !condition() { try await Task.sleep(for: .milliseconds(100)) }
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

        defaults.set("coverFlow", forKey: "libraryMode")
        func at(_ index: Int) -> LibraryPlace { LibraryPlace(recordID: sorted[index].persistentModelID) }
        try await photograph("1-dark", LibraryView(place: at(4)), .dark)
        try await photograph("2-light", LibraryView(place: at(12)), .light)
        try await photograph("3-largetext", LibraryView(place: at(2)), .light, .accessibility3)
        try await photograph("4-moving", CoverFlowStage(position: 3.4, records: sorted, reduceMotion: false) { _ in }
            .frame(height: 460).background(LibraryColors.coverFlow.background), .dark)
        try await photograph("5-reduced", CoverFlowStage(position: 3, records: sorted, reduceMotion: true) { _ in }
            .frame(height: 460).background(LibraryColors.coverFlow.background), .dark)
        defaults.set("crate", forKey: "libraryMode")
        try await photograph("6-crate", LibraryView(place: at(3)), .dark)
        for key in ["libraryMode", "librarySort"] { defaults.removeObject(forKey: key) }
    }
}
