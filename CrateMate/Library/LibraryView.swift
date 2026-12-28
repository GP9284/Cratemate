import SwiftData
import SwiftUI

/// The library. Shows the Wall for now; Crate and Cover flow join it later in issue #6.
struct LibraryView: View {
    @Query(LibraryView.everyRecord) private var records: [Record]
    @AppStorage("wallSort") private var sort = WallSort.color
    @AppStorage("wallColumns") private var columns = 3
    @State private var isAdding = false
    @State private var editing: Record?

    private static var everyRecord: FetchDescriptor<Record> {
        var descriptor = FetchDescriptor<Record>()
        // Every cover is needed to sort by colour, so they're fetched together.
        descriptor.relationshipKeyPathsForPrefetching = [\.photos]
        return descriptor
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            if records.isEmpty {
                emptyLibrary
            } else {
                WallView(records: records, sort: sort, columns: columns) { editing = $0 }
            }
        }
        .foregroundStyle(Color.wallInk)
        .background(Color.wallBackground)
        .sheet(isPresented: $isAdding) { RecordEditor() }
        .sheet(item: $editing) { RecordEditor(record: $0) }
    }

    private var header: some View {
        VStack(spacing: 8) {
            HStack {
                Text("Library")
                    .font(.title(size: 38))
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                roundButton("Add a record", systemImage: "plus") { isAdding = true }
            }
            if !records.isEmpty {
                HStack {
                    ViewThatFits(in: .horizontal) {
                        sortButtons
                        sortMenu
                    }
                    Spacer()
                    roundButton("Covers across", systemImage: "square.grid.\(columns == 2 ? "2x2" : columns == 3 ? "3x3" : "4x3").fill") {
                        columns = columns >= 4 ? 2 : columns + 1
                    }
                    .accessibilityValue("\(columns)")
                }
            }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 10)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    private var sortButtons: some View {
        HStack(spacing: 4) {
            ForEach(WallSort.allCases, id: \.self) { choice in
                let isChosen = choice == sort
                Button { sort = choice } label: {
                    Text(choice.name)
                        .font(.text(size: 16, bold: true))
                        .lineLimit(1)
                        .fixedSize()
                        .padding(.horizontal, 13)
                        .frame(minHeight: 44)
                        .foregroundStyle(isChosen ? Color.wallBackground : .wallInk)
                        .background(isChosen ? Color.wallInk : .clear, in: .capsule)
                        .contentShape(.capsule)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Sort by \(choice.name)")
                .accessibilityAddTraits(isChosen ? .isSelected : [])
            }
        }
    }

    /// Used when large text leaves no room for the buttons.
    private var sortMenu: some View {
        Menu {
            Picker("Sort by", selection: $sort) {
                ForEach(WallSort.allCases, id: \.self) { Text($0.name).tag($0) }
            }
        } label: {
            HStack(spacing: 6) {
                Text(sort.name)
                Image(systemName: "chevron.down").imageScale(.small)
            }
            .font(.text(size: 16, bold: true))
            .padding(.horizontal, 16)
            .frame(minHeight: 44)
            .foregroundStyle(Color.wallBackground)
            .background(Color.wallInk, in: .capsule)
        }
        .accessibilityLabel("Sort by")
        .accessibilityValue(sort.name)
    }

    private func roundButton(
        _ title: LocalizedStringKey, systemImage: String, action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: 18, weight: .bold))
                .frame(width: 44, height: 44)
                .background(Color.wallControl, in: .circle)
                .contentShape(.circle)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
    }

    private var emptyLibrary: some View {
        ContentUnavailableView {
            Label("No records yet", systemImage: "opticaldisc")
                .font(.title(size: 30, relativeTo: .title))
        } description: {
            Text("Add the first one from your collection.")
                .font(.text(size: 17))
        } actions: {
            Button { isAdding = true } label: {
                Text("Add a record")
                    .font(.text(size: 18, bold: true))
                    .padding(.horizontal, 22)
                    .frame(minHeight: 50)
                    .foregroundStyle(Color.wallBackground)
                    .background(Color.wallInk, in: .capsule)
            }
            .buttonStyle(.plain)
        }
    }
}

#Preview {
    LibraryView()
        .modelContainer(for: Record.self, inMemory: true)
}
