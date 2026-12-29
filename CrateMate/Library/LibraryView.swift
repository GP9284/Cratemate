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
    /// `nil` shows every record.
    @State private var crateID: PersistentIdentifier?
    @State private var sheet: LibrarySheet?

    init(place: LibraryPlace = LibraryPlace(), crateID: PersistentIdentifier? = nil) {
        _place = State(initialValue: place)
        _crateID = State(initialValue: crateID)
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

    private var shownRecords: [Record] {
        if let crate { crate.records ?? [] } else { records }
    }

    var body: some View {
        let shown = shownRecords
        VStack(spacing: 0) {
            LibraryHeader(
                crates: crates, crate: crate, hasRecords: !shown.isEmpty,
                crateID: $crateID, mode: $mode, sort: newSort, columns: $columns
            ) { sheet = $0 }
            Group {
                if shown.isEmpty {
                    empty
                } else {
                    let sorted = sort.sort(shown)
                    switch mode {
                    case .crate:
                        CrateView(records: sorted, place: place) { sheet = .edit($0) }
                    case .coverFlow:
                        CoverFlowView(records: sorted, place: place) { sheet = .edit($0) }
                    case .wall:
                        WallView(records: sorted, sort: sort, columns: columns, place: place) { sheet = .edit($0) }
                    }
                }
            }
            // Starts afresh when moving between crates.
            .id(crate?.persistentModelID)
        }
        .foregroundStyle(mode.colors.ink)
        .background(mode.colors.background)
        .sheet(item: $sheet) { sheet in
            switch sheet {
            case .add: RecordEditor(crate: crate)
            case .edit(let record): RecordEditor(record: record)
            case .manageCrates: ManageCratesView()
            case .chooseRecords(let crate): CrateRecordsView(crate: crate)
            }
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
    case edit(Record)
    case manageCrates
    case chooseRecords(Crate)

    var id: AnyHashable {
        switch self {
        case .add: "add"
        case .edit(let record): record.persistentModelID
        case .manageCrates: "manageCrates"
        case .chooseRecords(let crate): crate.persistentModelID
        }
    }
}

#Preview {
    LibraryView()
        .modelContainer(for: Record.self, inMemory: true)
}
