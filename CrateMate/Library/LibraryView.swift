import SwiftData
import SwiftUI

/// A plain list of every record, until the Crate, Cover flow and Wall views replace it in issue #6.
struct LibraryView: View {
    @Query(sort: [SortDescriptor(\Record.artist), SortDescriptor(\Record.title)]) private var records: [Record]
    @State private var isAdding = false
    @State private var editing: Record?

    var body: some View {
        NavigationStack {
            List(records) { record in
                Button { editing = record } label: { RecordRow(record: record) }
                    .foregroundStyle(.primary)
            }
            .overlay {
                if records.isEmpty {
                    ContentUnavailableView {
                        Label("No records yet", systemImage: "opticaldisc")
                    } description: {
                        Text("Add the first one from your collection.")
                    } actions: {
                        Button("Add a record") { isAdding = true }
                            .buttonStyle(.borderedProminent)
                    }
                }
            }
            .navigationTitle("Library")
            .toolbar {
                Button("Add a record", systemImage: "plus") { isAdding = true }
            }
        }
        .sheet(isPresented: $isAdding) { RecordEditor() }
        .sheet(item: $editing) { RecordEditor(record: $0) }
    }
}

private struct RecordRow: View {
    let record: Record

    var body: some View {
        HStack(spacing: 12) {
            ThumbnailView(imageID: record.cover?.imageID) { CoverPlaceholder() }
                .frame(width: 56, height: 56)
                .accessibilityHidden(true)
            VStack(alignment: .leading) {
                Text(record.title).font(.headline)
                Text(record.artist).foregroundStyle(.secondary)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

#Preview {
    LibraryView()
        .modelContainer(for: Record.self, inMemory: true)
}
