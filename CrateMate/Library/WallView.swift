import SwiftUI

/// Every cover, edge to edge.
struct WallView: View {
    /// Already sorted.
    let records: [Record]
    let sort: LibrarySort
    /// How many covers fit across the screen.
    let columns: Int
    let place: LibraryPlace
    let open: (Record) -> Void

    /// Whether the user has scrolled since the app last did. The place only follows the user.
    @State private var isUserScrolling = false

    private var layout: WallLayout {
        WallLayout(count: records.count, columns: columns, showsLargeCover: sort == .newest)
    }

    var body: some View {
        let layout = layout
        ScrollViewReader { scroller in
            GeometryReader { geometry in
                let side = geometry.size.width / CGFloat(columns)
                ScrollView {
                    VStack(spacing: 0) {
                        if layout.hasLargeCover {
                            LargeCoverLayout {
                                ForEach(records.prefix(3), content: tile)
                            }
                        }
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: columns), spacing: 0) {
                            ForEach(layout.hasLargeCover ? records.dropFirst(3) : records[...], content: tile)
                        }
                    }
                }
                .onScrollGeometryChange(for: ClosedRange<Int>.self) { scroll in
                    WallLayout.fullyVisibleRows(in: scroll, side: side)
                } action: { _, rows in
                    if isUserScrolling { keepPlace(visibleRows: rows) }
                }
                .onScrollPhaseChange { _, phase, scroll in
                    if phase != .idle {
                        isUserScrolling = true
                    } else if isUserScrolling {
                        // A very quick scroll can be over before it's followed.
                        keepPlace(visibleRows: WallLayout.fullyVisibleRows(in: scroll.geometry, side: side))
                    }
                }
                .onAppear { scrollToPlace(with: scroller) }
                // Starts afresh when the covers move. Jumping within the old layout lands in the wrong spot.
                .id([sort.rawValue, String(columns)])
            }
        }
    }

    /// Jumps once. Binding the scroll position instead stops it being scrolled by anything else.
    private func scrollToPlace(with scroller: ScrollViewProxy) {
        isUserScrolling = false
        guard let recordID = place.recordID else { return }
        scroller.scrollTo(recordID, anchor: .top)
    }

    /// Only moves the place when its record has scrolled out of sight.
    private func keepPlace(visibleRows: ClosedRange<Int>) {
        if let index = place.index(in: records), visibleRows.contains(layout.row(of: index)) { return }
        guard !records.isEmpty else { return }
        place.recordID = records[layout.firstIndex(inRow: visibleRows.lowerBound)].persistentModelID
    }

    private func tile(_ record: Record) -> some View {
        Button {
            place.recordID = record.persistentModelID
            open(record)
        } label: {
            CoverView(record: record)
                .opensRecord(record)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(record.title), \(record.artist)")
        .accessibilityHint("Opens the record")
    }
}

/// Which covers are in which row.
struct WallLayout {
    let count: Int
    let columns: Int
    /// With three across, the first record is shown large, with the next two beside it.
    let hasLargeCover: Bool

    init(count: Int, columns: Int, showsLargeCover: Bool) {
        self.count = count
        self.columns = columns
        hasLargeCover = showsLargeCover && columns == 3 && count >= 3
    }

    func row(of index: Int) -> Int {
        guard hasLargeCover else { return index / columns }
        return index < 3 ? index / 2 : 2 + (index - 3) / 3
    }

    func firstIndex(inRow row: Int) -> Int {
        let index = hasLargeCover ? (row < 2 ? 0 : 3 + (row - 2) * 3) : row * columns
        return min(max(index, 0), max(count - 1, 0))
    }

    static func fullyVisibleRows(in scroll: ScrollGeometry, side: CGFloat) -> ClosedRange<Int> {
        fullyVisibleRows(
            offset: scroll.contentOffset.y + scroll.contentInsets.top,
            height: scroll.containerSize.height - scroll.contentInsets.top - scroll.contentInsets.bottom,
            side: side
        )
    }

    static func fullyVisibleRows(offset: CGFloat, height: CGFloat, side: CGFloat) -> ClosedRange<Int> {
        guard side > 0 else { return 0...0 }
        // A row that's only just cut off still counts.
        let first = max(0, Int((offset / side - 0.1).rounded(.up)))
        let last = Int(((offset + height) / side + 0.1).rounded(.down)) - 1
        return first...max(first, last)
    }
}

/// One square two thirds of the width, with two small ones stacked beside it.
private struct LargeCoverLayout: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.replacingUnspecifiedDimensions().width
        return CGSize(width: width, height: width * 2 / 3)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let side = bounds.width / 3
        for (index, subview) in subviews.enumerated() {
            let size = index == 0 ? side * 2 : side
            let point = index == 0
                ? bounds.origin
                : CGPoint(x: bounds.minX + side * 2, y: bounds.minY + side * CGFloat(index - 1))
            subview.place(at: point, proposal: ProposedViewSize(width: size, height: size))
        }
    }
}
