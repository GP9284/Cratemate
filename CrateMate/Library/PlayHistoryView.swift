import SwiftData
import SwiftUI

/// Every play, newest first, for one record or the whole library.
struct PlayHistoryView: View {
    /// `nil` shows every record's plays.
    var record: Record?

    @Query(sort: \Play.date, order: .reverse) private var plays: [Play]
    @State private var editing: Play?
    @State private var isAdding = false
    @State private var problem: String?
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let months = PlayMonth.group(shownPlays)
        NavigationStack {
            List {
                ForEach(months) { month in
                    Section(month.date.formatted(.dateTime.month(.wide).year())) {
                        ForEach(month.plays) { play in
                            Button { editing = play } label: {
                                PlayRow(play: play, showsRecord: record == nil)
                            }
                            .foregroundStyle(.primary)
                            .accessibilityHint("Edits the play")
                        }
                        .onDelete { offsets in delete(offsets.map { month.plays[$0] }) }
                    }
                }
            }
            .overlay {
                if months.isEmpty {
                    ContentUnavailableView(
                        "No plays yet", systemImage: "opticaldisc",
                        description: Text("Open a record and tap “Played it” when you put it on.")
                    )
                }
            }
            .navigationTitle(record?.title ?? String(localized: "Play history"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if record != nil {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Log a play", systemImage: "plus") { isAdding = true }
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .sheet(item: $editing) { PlayEditor(play: $0) }
        .sheet(isPresented: $isAdding) {
            if let record { PlayEditor(record: record) }
        }
        .problemAlert($problem)
    }

    private var shownPlays: [Play] {
        let plays = plays.filter { !$0.isGone }
        guard let id = record?.persistentModelID else { return plays }
        return plays.filter { $0.record?.persistentModelID == id }
    }

    private func delete(_ plays: [Play]) {
        do {
            for play in plays { try play.deleteFromHistory(in: context) }
        } catch {
            problem = String(localized: "The play couldn't be deleted. \(error.localizedDescription)")
        }
    }
}

struct PlayMonth: Identifiable {
    let date: Date
    var plays: [Play]
    var id: Date { date }

    /// Keeps the order of the plays.
    static func group(_ plays: [Play], calendar: Calendar = .current) -> [PlayMonth] {
        plays.reduce(into: []) { months, play in
            let start = calendar.dateInterval(of: .month, for: play.date)?.start ?? play.date
            if months.last?.date == start {
                months[months.count - 1].plays.append(play)
            } else {
                months.append(PlayMonth(date: start, plays: [play]))
            }
        }
    }
}

struct PlayRow: View {
    let play: Play
    let showsRecord: Bool

    var body: some View {
        // The list can redraw a row before dropping it.
        if !play.isGone { row }
    }

    private var row: some View {
        HStack(spacing: 12) {
            if showsRecord {
                Group {
                    if let record = play.record {
                        CoverView(record: record)
                    } else {
                        MadeUpCover(title: play.title, artist: play.artist)
                    }
                }
                .frame(width: 44, height: 44)
                .accessibilityHidden(true)
                VStack(alignment: .leading) {
                    Text(play.shownTitle).font(.headline)
                    Text(play.shownArtist)
                    Text(Play.name(of: play.sides)).foregroundStyle(.secondary)
                }
            } else {
                Text(Play.name(of: play.sides))
            }
            Spacer()
            Text(play.date.formatted(.dateTime.day().month(.abbreviated)))
                .foregroundStyle(.secondary)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
