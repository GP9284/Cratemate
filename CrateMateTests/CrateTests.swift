import SwiftData
import SwiftUI
import Testing
@testable import CrateMate

@MainActor
struct CrateTests {
    @Test func draggingDownMovesDeeperIntoTheCrate() {
        #expect(CrateMotion.position(from: 3, drag: 80, count: 10) == 4)
        #expect(CrateMotion.position(from: 3, drag: -40, count: 10) == 2.5)
    }

    @Test func fasterFlicksGoFurtherAndStopAtTheEnds() {
        #expect(CrateMotion.landing(from: 3, predictedDrag: 100, count: 100) == 4)
        #expect(CrateMotion.landing(from: 3, predictedDrag: 1600, count: 100) == 23)
        #expect(CrateMotion.landing(from: 3, predictedDrag: 99_999, count: 100) == 99)
        #expect(CrateMotion.landing(from: 3, predictedDrag: -99_999, count: 100) == 0)
        // A slow, short drag settles back.
        #expect(CrateMotion.landing(from: 3, predictedDrag: 20, count: 100) == 3)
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
        // Scrolling back to the top leaves record 40 behind.
        scrollView.setContentOffset(CGPoint(x: 0, y: -scrollView.adjustedContentInset.top), animated: true)
        try await wait { place.index(in: records) == 0 }
        #expect(place.index(in: records) == 0)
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
            #expect(abs(top(of: window) - expected) < 2, "\(columns) across")
            #expect(place.index(in: records) == 40)
        }
    }

    // Temporary: shows whether the test's own scrolling works on a plain list.
    @Test func scrollAPlainList() async throws {
        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        for animated in [true, false] {
            let window = UIWindow(windowScene: scene)
            window.rootViewController = UIHostingController(rootView: ScrollView { Color.red.frame(height: 5000) }
                .onScrollPhaseChange { _, phase in print("SCROLL plain \(animated) phase \(phase)") })
            window.makeKeyAndVisible()
            try await Task.sleep(for: .seconds(1))
            let scrollView = try #require(findScrollView(in: window))
            print("SCROLL plain \(animated) before \(scrollView.contentOffset.y)")
            scrollView.setContentOffset(CGPoint(x: 0, y: 900), animated: animated)
            try await Task.sleep(for: .seconds(2))
            print("SCROLL plain \(animated) after \(scrollView.contentOffset.y)")
            window.isHidden = true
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
