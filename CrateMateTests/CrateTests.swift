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

        func findScrollView(in view: UIView) -> UIScrollView? {
            view as? UIScrollView ?? view.subviews.lazy.compactMap(findScrollView).first
        }
        func wait(until condition: () -> Bool) async throws {
            for _ in 0..<50 where !condition() { try await Task.sleep(for: .milliseconds(100)) }
        }
        let side = window.bounds.width / 4
        try await wait(until: { (findScrollView(in: window)?.contentOffset.y ?? 0) > side })
        let scrollView = try #require(findScrollView(in: window))
        let top = scrollView.contentOffset.y + scrollView.adjustedContentInset.top
        #expect(abs(top - side * 10) < 2)
        #expect(place.index(in: records) == 40)

        print("SCROLL test: going to top from \(top)")
        // Scrolling back to the top leaves record 40 behind.
        scrollView.setContentOffset(CGPoint(x: 0, y: -scrollView.adjustedContentInset.top), animated: true)
        try await wait(until: { place.index(in: records) == 0 })
        print("SCROLL test: ended at \(scrollView.contentOffset.y)")
        #expect(place.index(in: records) == 0)
    }
}
