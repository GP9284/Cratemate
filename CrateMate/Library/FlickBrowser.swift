import SwiftUI

/// Moves through records one at a time by flicking. Shared by the Crate and Cover flow, which draw it differently.
struct FlickBrowser<Stage: View, Controls: View>: View {
    /// Already sorted.
    let records: [Record]
    let place: LibraryPlace
    let direction: FlickDirection
    let open: (Record) -> Void
    /// The covers. Takes the drags and taps.
    @ViewBuilder let stage: (Flick) -> Stage
    /// Shown below the covers.
    @ViewBuilder let controls: (Flick) -> Controls

    /// Which record is in front. Between two whole numbers while moving.
    @State private var position: Double
    /// Where the current drag began.
    @State private var dragStart: Double?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    init(
        records: [Record], place: LibraryPlace, direction: FlickDirection, open: @escaping (Record) -> Void,
        @ViewBuilder stage: @escaping (Flick) -> Stage, @ViewBuilder controls: @escaping (Flick) -> Controls
    ) {
        self.records = records
        self.place = place
        self.direction = direction
        self.open = open
        self.stage = stage
        self.controls = controls
        _position = State(initialValue: Double(place.index(in: records) ?? 0))
    }

    private var index: Int { FlickMotion.clamp(Int(position.rounded()), count: records.count) }

    var body: some View {
        if !records.isEmpty {
            let flick = Flick(
                position: position, index: index, reduceMotion: reduceMotion,
                move: move, skim: { position = reduceMotion ? $0.rounded() : $0 },
                tap: { tapped in
                    if tapped == index { open(records[tapped]) } else { move(to: tapped) }
                }
            )
            VStack(spacing: 0) {
                interactive(stage(flick))
                controls(flick)
            }
            .onChange(of: index, initial: true) { place.recordID = records[index].persistentModelID }
            // Adding, deleting or sorting can move the current record.
            .onChange(of: records) {
                position = Double(place.index(in: records) ?? index)
            }
        }
    }

    private func interactive(_ stage: Stage) -> some View {
        stage
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 7)
                    .onChanged { drag in
                        if dragStart == nil { hideKeyboard() }
                        let start = dragStart ?? position
                        dragStart = start
                        let moved = FlickMotion.position(
                            from: start, moved: direction.records(for: drag.translation), count: records.count
                        )
                        position = reduceMotion ? moved.rounded() : moved
                    }
                    .onEnded { drag in
                        let start = dragStart ?? position
                        dragStart = nil
                        move(to: FlickMotion.landing(
                            from: start, moved: direction.records(for: drag.predictedEndTranslation), count: records.count
                        ))
                    }
            )
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(records[index].title), \(records[index].artist)")
            .accessibilityValue("\(index + 1) of \(records.count)")
            .accessibilityHint("Opens the record. Swipe up or down to flick through.")
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { open(records[index]) }
            .accessibilityAdjustableAction { direction in
                switch direction {
                case .increment: move(to: index + 1)
                case .decrement: move(to: index - 1)
                @unknown default: break
                }
            }
    }

    /// Searching leaves it covering half of the records.
    private func hideKeyboard() {
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }

    private func move(to target: Int) {
        let target = FlickMotion.clamp(target, count: records.count)
        // Longer flicks take a little longer, so the covers can be seen going past.
        let duration = min(0.38 + abs(Double(target) - position) * 0.03, 1)
        withAnimation(reduceMotion ? nil : .timingCurve(0.2, 0.8, 0.3, 1, duration: duration)) {
            position = Double(target)
        }
    }
}

/// What a view needs to draw the records and move through them.
struct Flick {
    let position: Double
    /// The record in front.
    let index: Int
    let reduceMotion: Bool
    /// Glides to a record.
    let move: (Int) -> Void
    /// Goes straight to a position, for following a slider.
    let skim: (Double) -> Void
    /// Opens the record in front, or brings another one to the front.
    let tap: (Int) -> Void
}

/// Which way to drag to reach the next record.
enum FlickDirection {
    case down
    case left

    func records(for drag: CGSize) -> Double {
        switch self {
        case .down: drag.height / 80
        case .left: -drag.width / 75
        }
    }
}

enum FlickMotion {
    static func clamp(_ index: Int, count: Int) -> Int {
        max(0, min(count - 1, index))
    }

    static func position(from start: Double, moved: Double, count: Int) -> Double {
        max(0, min(Double(count - 1), start + moved))
    }

    /// Where to settle once the thumb lifts. A faster flick is predicted to travel further.
    static func landing(from start: Double, moved: Double, count: Int) -> Int {
        clamp(Int(position(from: start, moved: moved, count: count).rounded()), count: count)
    }
}
