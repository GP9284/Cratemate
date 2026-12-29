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
}

/// These put a window on the screen, so they take turns. One covered by another may not scroll.
@MainActor
@Suite(.serialized)
struct WallOnScreenTests {
    // Temporary: finds out when scrolling doesn't run.
    @Test(arguments: 0..<12) func diagnoseScrolling(run: Int) async throws {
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
        let start = ContinuousClock.now
        try await wait { top(of: window) > 900 }
        let opened = ContinuousClock.now - start
        // Odd runs give the jump time to settle.
        if run % 2 == 1 { try await Task.sleep(for: .seconds(1)) }
        let before = scene.activationState.rawValue
        let scrollView = try #require(findScrollView(in: window))
        scrollView.setContentOffset(CGPoint(x: 0, y: -scrollView.adjustedContentInset.top), animated: true)
        var tops: [Int] = []
        for _ in 0..<20 {
            try await Task.sleep(for: .milliseconds(100))
            tops.append(Int(top(of: window)))
        }
        let same = findScrollView(in: window) === scrollView
        print("DIAG run \(run) opened \(opened) active \(before)->\(scene.activationState.rawValue) same \(same) place \(place.index(in: records) ?? -1) tops \(tops)")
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
}
