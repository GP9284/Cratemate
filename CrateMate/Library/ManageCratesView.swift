import SwiftData
import SwiftUI

/// Create, rename, reorder and delete crates.
struct ManageCratesView: View {
    @Query(sort: [SortDescriptor(\Crate.order), SortDescriptor(\Crate.name)]) private var crates: [Crate]
    @State private var isAdding = false
    @State private var renaming: Crate?
    @State private var deleting: Crate?
    @State private var name = ""
    @State private var problem: String?

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                ForEach(crates) { crate in
                    Button {
                        name = crate.name
                        renaming = crate
                    } label: {
                        CrateRow(crate: crate)
                    }
                    .foregroundStyle(.primary)
                    .accessibilityHint("Renames the crate")
                    .swipeActions {
                        // Not a destructive role, which would take the row away before asking.
                        Button("Delete", systemImage: "trash") { deleting = crate }
                            .tint(.red)
                    }
                }
                .onMove { source, destination in
                    attempt { try Crate.move(crates, from: source, to: destination, in: context) }
                }
                Button("New crate", systemImage: "plus", action: startAdding)
            }
            .overlay {
                if crates.isEmpty {
                    ContentUnavailableView {
                        Label("No crates yet", systemImage: "shippingbox")
                    } description: {
                        Text("Use crates to group records, such as favourites or a set for a party. A record can be in several.")
                    } actions: {
                        Button("New crate", action: startAdding)
                            .buttonStyle(.borderedProminent)
                    }
                    .background(Color(.systemGroupedBackground))
                }
            }
            .navigationTitle("Crates")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    if crates.count > 1 { EditButton() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .alert("New crate", isPresented: $isAdding) {
            TextField("Name", text: $name)
            Button("Cancel", role: .cancel) {}
            Button("Add") { attempt { try Crate.add(named: name, in: context) } }
        }
        .alert("Rename crate", isPresented: isPresent($renaming), presenting: renaming) { crate in
            TextField("Name", text: $name)
            Button("Cancel", role: .cancel) {}
            Button("Rename") { attempt { try crate.rename(to: name, in: context) } }
        }
        .confirmationDialog(
            "Delete “\(deleting?.name ?? "")”?", isPresented: isPresent($deleting),
            titleVisibility: .visible, presenting: deleting
        ) { crate in
            Button("Delete crate", role: .destructive) {
                // The question shows the crate's name, which can't be read once it's gone.
                deleting = nil
                attempt { try crate.deleteFromLibrary(in: context) }
            }
        } message: { _ in
            Text("Its records stay in your library.")
        }
        .alert("Something went wrong", isPresented: isPresent($problem), presenting: problem) { _ in
            Button("OK") {}
        } message: {
            Text($0)
        }
    }

    private func startAdding() {
        name = ""
        isAdding = true
    }

    private func attempt(_ change: () throws -> Void) {
        do {
            try change()
        } catch {
            problem = String(localized: "Your change couldn't be saved. \(error.localizedDescription)")
        }
    }

    private func isPresent<Value>(_ item: Binding<Value?>) -> Binding<Bool> {
        Binding { item.wrappedValue != nil } set: { if !$0 { item.wrappedValue = nil } }
    }
}

private struct CrateRow: View {
    let crate: Crate

    var body: some View {
        HStack {
            Text(crate.name)
            Spacer()
            Text("\(crate.records?.count ?? 0)")
                .foregroundStyle(.secondary)
                .accessibilityLabel("\(crate.records?.count ?? 0) records")
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// Ticks which records are in a crate. Each change is saved straight away.
struct CrateRecordsView: View {
    let crate: Crate

    @Query private var records: [Record]
    @State private var search = ""
    @State private var problem: String?
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    private var shown: [Record] {
        let search = search.trimmed
        return LibrarySort.artist.sort(search.isEmpty ? records : records.filter {
            $0.title.localizedStandardContains(search) || $0.artist.localizedStandardContains(search)
        })
    }

    var body: some View {
        let inCrate = Set((crate.records ?? []).map(\.persistentModelID))
        NavigationStack {
            List(shown) { record in
                let isIn = inCrate.contains(record.persistentModelID)
                Button { set(record, isIn: !isIn) } label: {
                    HStack(spacing: 12) {
                        CoverView(record: record)
                            .frame(width: 44, height: 44)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading) {
                            Text(record.title).font(.headline)
                            Text(record.artist).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Image(systemName: isIn ? "checkmark.circle.fill" : "circle")
                            .font(.title2)
                            .foregroundStyle(isIn ? AnyShapeStyle(.tint) : AnyShapeStyle(.secondary))
                            .accessibilityHidden(true)
                    }
                    .contentShape(Rectangle())
                }
                .foregroundStyle(.primary)
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(isIn ? .isSelected : [])
            }
            .searchable(text: $search, prompt: "Search records")
            .overlay {
                if shown.isEmpty, !search.trimmed.isEmpty { ContentUnavailableView.search(text: search) }
            }
            .navigationTitle(crate.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .alert(
            "Something went wrong",
            isPresented: Binding { problem != nil } set: { if !$0 { problem = nil } },
            presenting: problem
        ) { _ in
            Button("OK") {}
        } message: {
            Text($0)
        }
    }

    private func set(_ record: Record, isIn: Bool) {
        do {
            try crate.setContains(isIn, record, in: context)
        } catch {
            problem = String(localized: "Your change couldn't be saved. \(error.localizedDescription)")
        }
    }
}
