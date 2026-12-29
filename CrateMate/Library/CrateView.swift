import SwiftUI

/// Sleeves stacked front to back in a wooden crate, flicked through with a thumb.
struct CrateView: View {
    /// Already sorted.
    let records: [Record]
    let place: LibraryPlace
    let open: (Record) -> Void

    var body: some View {
        FlickBrowser(records: records, place: place, direction: .down, open: open) { flick in
            CrateStack(position: flick.position, records: records, reduceMotion: flick.reduceMotion, tap: flick.tap)
        } controls: { flick in
            CrateFront(
                record: records[flick.index],
                previous: flick.index > 0 ? { flick.move(flick.index - 1) } : nil,
                next: flick.index < records.count - 1 ? { flick.move(flick.index + 1) } : nil,
                pullOut: { open(records[flick.index]) }
            )
        }
    }
}

/// Draws the sleeves near the front. Animatable, so a long flick passes every sleeve on the way.
struct CrateStack: View, Animatable {
    var position: Double
    let records: [Record]
    let reduceMotion: Bool
    let tap: (Int) -> Void

    nonisolated var animatableData: Double {
        get { position }
        set { position = newValue }
    }

    /// How many sleeves show behind the front one.
    private static let depth = 5

    private var visible: Range<Int> {
        let first = max(0, Int(position.rounded(.down)))
        return first..<max(first, min(records.count, first + Self.depth + 2))
    }

    var body: some View {
        GeometryReader { geometry in
            // The crate hides the bottom edge of the sleeves.
            let height = geometry.size.height + 22
            let side = max(0, min(geometry.size.width * 0.744, height * 0.6))
            let step = max(0, min(46, (height - side - 12) / CGFloat(Self.depth)))
            ZStack(alignment: .top) {
                ForEach(visible.map { (index: $0, record: records[$0]) }, id: \.record.persistentModelID) { index, record in
                    sleeve(record, index: index, side: side, step: step)
                }
            }
            .frame(maxWidth: .infinity)
            .offset(y: height - side)
        }
    }

    private func sleeve(_ record: Record, index: Int, side: CGFloat, step: CGFloat) -> some View {
        // 0 is the front, 1 is the one behind it, and below 0 is falling forward.
        let distance = Double(index) - position
        let behind = max(distance, 0), fallen = max(-distance, 0)
        return CoverView(record: record)
            .overlay(alignment: .top) {
                // Real covers don't always have their title at the top. Taller than
                // the gap it shows through, as sleeves further back are drawn smaller.
                SleeveTitle(record: record, gap: step, height: step * 1.4, side: side)
                    // Fades quickly, so it isn't seen on top of the cover's own title.
                    .opacity(min(1, max(0, (behind - 0.6) * 5)))
            }
            .frame(width: side, height: side)
            .opensRecord(record)
            .shadow(color: .black.opacity(0.35), radius: 7, y: -3)
            .onTapGesture { tap(index) }
            .scaleEffect(1 - behind * 0.045, anchor: .top)
            .rotation3DEffect(
                .degrees(reduceMotion ? 0 : -fallen * 55), axis: (1, 0, 0), anchor: .top, perspective: 0.26
            )
            .offset(y: fallen * side * 1.1 - behind * step)
            // The furthest one fades in, so it doesn't pop up from nowhere.
            .opacity(min(1, max(0, (Double(Self.depth) + 1 - distance) * 2)))
            .zIndex(-Double(index))
    }
}

/// The strip of a sleeve that shows above the one in front.
private struct SleeveTitle: View {
    let record: Record
    let gap: CGFloat
    let height: CGFloat
    let side: CGFloat

    var body: some View {
        let color = CoverView.color(of: record)
        Text(record.title)
            .font(.custom("SofiaSansCondensed-ExtraBold", fixedSize: min(24, gap * 0.6)))
            .lineLimit(1)
            .foregroundStyle(color.ink)
            .padding(.horizontal, side * 0.06)
            .frame(maxWidth: .infinity, minHeight: gap, maxHeight: gap, alignment: .leading)
            .frame(height: height, alignment: .top)
            .background(color.color)
    }
}

private struct CrateFront: View {
    let record: Record
    let previous: (() -> Void)?
    let next: (() -> Void)?
    let pullOut: () -> Void

    var body: some View {
        VStack(spacing: 18) {
            VStack(alignment: .leading, spacing: 2) {
                Text(record.title)
                    .font(.title(size: 28, relativeTo: .title))
                Text(record.year.map { "\(record.artist), \(String($0))" } ?? record.artist)
                    .font(.text(size: 16, bold: true))
            }
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .foregroundStyle(Color.woodInk)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background { Color.paper.shadow(color: .woodInk.opacity(0.35), radius: 2, y: 2) }
            // The sleeve above already reads this out.
            .accessibilityHidden(true)

            HStack(spacing: 10) {
                arrow("Previous record", systemImage: "chevron.up", action: previous)
                Button(action: pullOut) {
                    Text("Pull it out")
                        .font(.text(size: 18, bold: true))
                        .frame(maxWidth: .infinity, minHeight: 56)
                        .background(Color.woodInk, in: .capsule)
                        .contentShape(.capsule)
                }
                arrow("Next record", systemImage: "chevron.down", action: next)
            }
            .buttonStyle(.plain)
            .foregroundStyle(Color.paper)
        }
        .padding(.horizontal, 20)
        .padding(.top, 26)
        .padding(.bottom, 14)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .background {
            Color.wood
                .overlay { WoodGrain().stroke(Color.woodGrain, lineWidth: 2) }
                .overlay(alignment: .top) { Color.woodEdge.frame(height: 7) }
                .clipped()
                .shadow(color: .black.opacity(0.35), radius: 9, y: -6)
                .ignoresSafeArea(edges: .bottom)
        }
    }

    private func arrow(_ title: LocalizedStringKey, systemImage: String, action: (() -> Void)?) -> some View {
        Button { action?() } label: {
            Image(systemName: systemImage)
                .font(.system(size: 20, weight: .bold))
                .frame(width: 56, height: 56)
                .background(Color.woodInk, in: .circle)
                .contentShape(.circle)
        }
        .accessibilityLabel(title)
        .disabled(action == nil)
        .opacity(action == nil ? 0.45 : 1)
    }
}

private struct WoodGrain: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        for (start, rise) in [(0.19, -0.07), (0.5, 0.08), (0.85, -0.06)] {
            let y = rect.height * start, wave = rect.height * rise
            path.move(to: CGPoint(x: 0, y: y))
            path.addCurve(
                to: CGPoint(x: rect.width, y: y),
                control1: CGPoint(x: rect.width * 0.35, y: y + wave * 2.5),
                control2: CGPoint(x: rect.width * 0.65, y: y - wave * 2.5)
            )
        }
        return path
    }
}
