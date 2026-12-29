import SwiftData
import SwiftUI

/// The ways to look through the library. The raw values are saved, so don't change them.
enum LibraryMode: String, CaseIterable {
    case crate
    case coverFlow
    case wall

    var name: String {
        switch self {
        case .crate: String(localized: "Crate")
        case .coverFlow: String(localized: "Cover flow")
        case .wall: String(localized: "Wall")
        }
    }

    var colors: LibraryColors {
        switch self {
        case .crate: .crate
        case .coverFlow: .coverFlow
        case .wall: .wall
        }
    }
}

/// The library, as a crate, a cover flow or a wall.
struct LibraryView: View {
    @Query(LibraryView.everyRecord) private var records: [Record]
    @Query(sort: [SortDescriptor(\Crate.order), SortDescriptor(\Crate.name)]) private var crates: [Crate]
    @AppStorage("libraryMode") private var mode = LibraryMode.crate
    @AppStorage("librarySort") private var sort = LibrarySort.color
    @AppStorage("wallColumns") private var columns = 3
    @State private var place: LibraryPlace
    /// Not remembered, so the app never opens with records missing.
    @State private var filter: LibraryFilter
    @State private var isSearching: Bool
    /// `nil` shows every record.
    @State private var crateID: PersistentIdentifier?
    @State private var sheet: LibrarySheet?
    @State private var opened: Record?
    @State private var deleting: Record?
    @State private var problem: String?
    @State private var isReviewing = false
    /// Only filled in while something needs it.
    @State private var plays: PlayTotals?
    @Namespace private var recordTransition
    @Environment(\.modelContext) private var context

    init(place: LibraryPlace = LibraryPlace(), crateID: PersistentIdentifier? = nil, filter: LibraryFilter = LibraryFilter()) {
        _place = State(initialValue: place)
        _crateID = State(initialValue: crateID)
        _filter = State(initialValue: filter)
        _isSearching = State(initialValue: !filter.search.isEmpty)
    }

    private static var everyRecord: FetchDescriptor<Record> {
        var descriptor = FetchDescriptor<Record>()
        // Every cover is needed to sort by colour, so they're fetched together.
        descriptor.relationshipKeyPathsForPrefetching = [\.photos]
        return descriptor
    }

    /// Choosing a new order starts from the beginning.
    private var newSort: Binding<LibrarySort> {
        Binding {
            sort
        } set: { choice in
            if choice != sort { place.recordID = nil }
            sort = choice
        }
    }

    /// The crate being looked at. Goes back to every record if it's deleted.
    private var crate: Crate? {
        crates.first { $0.persistentModelID == crateID }
    }

    private var recordsInCrate: [Record] {
        if let crate { crate.records ?? [] } else { records }
    }

    var body: some View {
        let records = recordsInCrate
        let needsPlays = sort.needsPlays || filter.neverPlayed
        let shown = filter.apply(to: records, plays: plays ?? PlayTotals())
        VStack(spacing: 0) {
            LibraryHeader(
                crates: crates, crate: crate, records: records, resultCount: shown.count,
                crateID: $crateID, mode: $mode, sort: newSort, columns: $columns,
                filter: $filter, isSearching: $isSearching
            ) { sheet = $0 } review: { isReviewing = true }
            if let year = YearReview.offeredYear(on: .now), !isSearching {
                YearReviewOffer(year: year) { isReviewing = true }
            }
            Group {
                if records.isEmpty {
                    empty
                } else if needsPlays && plays == nil {
                    // Still counting. Showing them now would lose your place.
                    Color.clear
                } else if shown.isEmpty {
                    noMatches
                } else {
                    let sorted = sort.sort(shown, plays: plays ?? PlayTotals())
                    switch mode {
                    case .crate:
                        CrateView(records: sorted, place: place) { opened = $0 }
                    case .coverFlow:
                        CoverFlowView(records: sorted, place: place) { opened = $0 }
                    case .wall:
                        WallView(records: sorted, sort: sort, columns: columns, place: place) { opened = $0 }
                    }
                }
            }
            // Starts afresh with a different set of records, at the same one if it's still there.
            .id([crate?.persistentModelID, filter, sort] as [AnyHashable?])
            .scrollDismissesKeyboard(.immediately)
        }
        // The keyboard covers the records instead of squashing them.
        .ignoresSafeArea(.keyboard)
        .foregroundStyle(mode.colors.ink)
        .background(mode.colors.background)
        .background {
            if needsPlays { PlayTotalsReader(totals: $plays) }
        }
        .environment(\.recordTransition, recordTransition)
        .fullScreenCover(item: $opened, onDismiss: deleteIfAsked) { record in
            RecordView(record: record) {
                deleting = record
                opened = nil
            }
            .navigationTransition(.zoom(sourceID: record.persistentModelID, in: recordTransition))
        }
        .fullScreenCover(isPresented: $isReviewing) { YearReviewView() }
        .problemAlert($problem)
        .sheet(item: $sheet) { sheet in
            switch sheet {
            case .add: RecordEditor(crate: crate)
            case .manageCrates: ManageCratesView()
            case .plays: PlayHistoryView()
            case .chooseRecords(let crate): CrateRecordsView(crate: crate)
            }
        }
    }

    /// Waits until the record screen has closed, as it can't show a deleted record.
    private func deleteIfAsked() {
        guard let record = deleting else { return }
        deleting = nil
        do {
            try record.deleteFromLibrary(in: context)
        } catch {
            problem = String(localized: "The record couldn't be deleted. \(error.localizedDescription)")
        }
    }

    @ViewBuilder private var empty: some View {
        if let crate, !records.isEmpty {
            message("This crate is empty", "Choose records from your library to put in it.", button: "Choose records") {
                sheet = .chooseRecords(crate)
            }
        } else {
            message("No records yet", "Add the first one from your collection.", button: "Add a record") {
                sheet = .add
            }
        }
    }

    @ViewBuilder private var noMatches: some View {
        Group {
            if filter.hasChoices {
                message("No records match", "Your filters may be hiding some.", button: "Clear filters") {
                    filter.clearChoices()
                }
            } else if crate != nil {
                message("Not in this crate", "It may be somewhere else in your library.", button: "Search all records") {
                    crateID = nil
                }
            } else {
                message("No records match", "Try an artist or a shorter word.", button: "Clear search") {
                    filter.search = ""
                }
            }
        }
        // At the top, clear of the keyboard.
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxHeight: .infinity, alignment: .top)
        .padding(.top, 20)
    }

    private func message(
        _ title: LocalizedStringKey, _ description: LocalizedStringKey, button: LocalizedStringKey,
        action: @escaping () -> Void
    ) -> some View {
        ContentUnavailableView {
            Label(title, systemImage: "opticaldisc")
                .font(.title(size: 30, relativeTo: .title))
        } description: {
            Text(description)
                .font(.text(size: 17))
                .foregroundStyle(mode.colors.ink)
        } actions: {
            Button(action: action) {
                Text(button)
                    .font(.text(size: 18, bold: true))
                    .padding(.horizontal, 22)
                    .frame(minHeight: 50)
                    .foregroundStyle(mode.colors.chosenInk)
                    .background(mode.colors.chosen, in: .capsule)
            }
            .buttonStyle(.plain)
        }
    }
}

/// The screens that open over the library.
enum LibrarySheet: Identifiable {
    case add
    case manageCrates
    case plays
    case chooseRecords(Crate)

    var id: AnyHashable {
        switch self {
        case .add: "add"
        case .manageCrates: "manageCrates"
        case .plays: "plays"
        case .chooseRecords(let crate): crate.persistentModelID
        }
    }
}

#Preview {
    LibraryView()
        .modelContainer(for: Record.self, inMemory: true)
}
