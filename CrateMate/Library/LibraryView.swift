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
    @AppStorage("libraryMode") private var mode = LibraryMode.crate
    @AppStorage("librarySort") private var sort = LibrarySort.color
    @AppStorage("wallColumns") private var columns = 3
    @State private var place: LibraryPlace
    @State private var isAdding = false
    @State private var editing: Record?

    init(place: LibraryPlace = LibraryPlace()) {
        _place = State(initialValue: place)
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

    var body: some View {
        VStack(spacing: 0) {
            LibraryHeader(
                hasRecords: !records.isEmpty, mode: $mode, sort: newSort, columns: $columns
            ) { isAdding = true }
            if records.isEmpty {
                emptyLibrary
            } else {
                let sorted = sort.sort(records)
                switch mode {
                case .crate:
                    CrateView(records: sorted, place: place) { editing = $0 }
                case .coverFlow:
                    CoverFlowView(records: sorted, place: place) { editing = $0 }
                case .wall:
                    WallView(records: sorted, sort: sort, columns: columns, place: place) { editing = $0 }
                }
            }
        }
        .foregroundStyle(mode.colors.ink)
        .background(mode.colors.background)
        .sheet(isPresented: $isAdding) { RecordEditor() }
        .sheet(item: $editing) { RecordEditor(record: $0) }
    }

    private var emptyLibrary: some View {
        ContentUnavailableView {
            Label("No records yet", systemImage: "opticaldisc")
                .font(.title(size: 30, relativeTo: .title))
        } description: {
            Text("Add the first one from your collection.")
                .font(.text(size: 17))
                .foregroundStyle(mode.colors.ink)
        } actions: {
            Button { isAdding = true } label: {
                Text("Add a record")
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

#Preview {
    LibraryView()
        .modelContainer(for: Record.self, inMemory: true)
}
