import SwiftUI

/// The current cover faces forward, with the others tilted away on both sides and reflected below.
struct CoverFlowView: View {
    /// Already sorted.
    let records: [Record]
    let place: LibraryPlace
    let open: (Record) -> Void

    var body: some View {
        FlickBrowser(records: records, place: place, direction: .left, open: open) { flick in
            CoverFlowStage(position: flick.position, records: records, reduceMotion: flick.reduceMotion, tap: flick.tap)
        } controls: { flick in
            controls(flick)
        }
    }

    private func controls(_ flick: Flick) -> some View {
        let record = records[flick.index]
        let colors = LibraryColors.coverFlow
        return VStack(spacing: 14) {
            VStack(spacing: 6) {
                Text(record.title)
                    .font(.title(size: 38))
                Text(record.year.map { "\(record.artist), \(String($0))" } ?? record.artist)
                    .font(.text(size: 18, bold: true))
            }
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            // The cover above already reads this out.
            .accessibilityHidden(true)

            if records.count > 1 {
                Slider(
                    value: Binding(get: { flick.position }, set: { flick.skim($0) }),
                    in: 0...Double(records.count - 1)
                ) {
                    Text("Skim through the library")
                } onEditingChanged: { isEditing in
                    if !isEditing { flick.move(flick.index) }
                }
                .tint(colors.chosen)
                .frame(minHeight: 44)
                .accessibilityValue(record.title)
            }

            Button { open(record) } label: {
                Text("Open record")
                    .font(.text(size: 18, bold: true))
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .foregroundStyle(colors.chosenInk)
                    .background(colors.chosen, in: .capsule)
                    .contentShape(.capsule)
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 20)
        .padding(.bottom, 14)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }
}

/// Draws the covers near the front. Animatable, so a long flick passes every cover on the way.
struct CoverFlowStage: View, Animatable {
    var position: Double
    let records: [Record]
    let reduceMotion: Bool
    let tap: (Int) -> Void

    nonisolated var animatableData: Double {
        get { position }
        set { position = newValue }
    }

    /// How much of each cover is reflected.
    private static let reflection = 0.55

    private var visible: Range<Int> {
        let first = max(0, Int(position.rounded()) - 6)
        return first..<max(first, min(records.count, Int(position.rounded()) + 7))
    }

    var body: some View {
        GeometryReader { geometry in
            let side = max(0, min(geometry.size.width * 0.59, geometry.size.height / (1.15 + Self.reflection)))
            ZStack {
                ForEach(visible.map { (index: $0, record: records[$0]) }, id: \.record.persistentModelID) { index, record in
                    let distance = Double(index) - position
                    ReflectedCover(record: record, side: side, reflection: Self.reflection)
                        .onTapGesture { tap(index) }
                        .projectionEffect(ProjectionTransform(
                            Self.transform(distance: distance, side: side, reduceMotion: reduceMotion)
                        ))
                        .zIndex(-abs(distance))
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .clipped()
    }

    /// Tilts a cover, and moves it aside and back. Every cover is seen from the same
    /// point, in front of the middle one.
    nonisolated static func transform(distance: Double, side: CGFloat, reduceMotion: Bool) -> CATransform3D {
        guard side > 0 else { return CATransform3DIdentity }
        // The first cover on each side does all the turning. The rest line up behind it.
        let turn = max(-1, min(1, distance))
        let angle = reduceMotion ? 0 : -turn * 68 * .pi / 180
        var perspective = CATransform3DIdentity
        perspective.m34 = -1 / (side * 3.7)

        var transform = CATransform3DMakeTranslation(-side / 2, -side * 0.58, 0)
        transform = CATransform3DConcat(transform, CATransform3DMakeRotation(angle, 0, 1, 0))
        transform = CATransform3DConcat(transform, CATransform3DMakeTranslation(
            (turn * 0.6 + (distance - turn) * 0.148) * side, 0, -abs(turn) * 0.65 * side
        ))
        transform = CATransform3DConcat(transform, perspective)
        return CATransform3DConcat(transform, CATransform3DMakeTranslation(side / 2, side * 0.58, 0))
    }
}

private struct ReflectedCover: View {
    let record: Record
    let side: CGFloat
    let reflection: Double

    var body: some View {
        let background = LibraryColors.coverFlow.background
        VStack(spacing: 2) {
            CoverView(record: record)
                .frame(width: side, height: side)
                .opensRecord(record)
            CoverView(record: record)
                .frame(width: side, height: side)
                .scaleEffect(y: -1)
                .frame(height: side * reflection, alignment: .top)
                .clipped()
                .overlay {
                    LinearGradient(colors: [background.opacity(0.62), background], startPoint: .top, endPoint: .bottom)
                }
        }
        // Solid, so covers further back don't show through.
        .background(background)
    }
}
