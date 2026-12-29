import SwiftData
import SwiftUI

/// How often, and how recently, every record has been played.
///
/// Counted from a list of all the plays, as looking up each record's own plays is slow in a big library.
struct PlayTotals: Equatable {
    private var counts: [PersistentIdentifier: Int] = [:]
    private var last: [PersistentIdentifier: Date] = [:]

    init(_ plays: [Play] = []) {
        for play in plays where !play.isGone {
            guard let id = play.record?.persistentModelID else { continue }
            counts[id, default: 0] += 1
            last[id] = max(last[id] ?? .distantPast, play.date)
        }
    }

    func count(for record: Record) -> Int { counts[record.persistentModelID] ?? 0 }
    func lastPlayed(_ record: Record) -> Date? { last[record.persistentModelID] }
}

/// Keeps the totals up to date while it's on screen. It has nothing to see.
struct PlayTotalsReader: View {
    @Binding var totals: PlayTotals?
    @Query private var plays: [Play]

    init(totals: Binding<PlayTotals?>) {
        _totals = totals
    }

    var body: some View {
        let latest = PlayTotals(plays)
        Color.clear
            .onChange(of: latest, initial: true) { totals = latest }
            .accessibilityHidden(true)
    }
}
