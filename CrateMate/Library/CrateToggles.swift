import SwiftData
import SwiftUI

/// A switch for each crate, and a way to add another. Goes in a form.
struct CrateToggles: View {
    @Binding var crateIDs: Set<PersistentIdentifier>

    @State private var isAdding = false
    @State private var name = ""
    @State private var problem: String?
    @Query(sort: [SortDescriptor(\Crate.order), SortDescriptor(\Crate.name)]) private var crates: [Crate]
    @Environment(\.modelContext) private var context

    var body: some View {
        ForEach(crates) { crate in
            Toggle(crate.name, isOn: Binding {
                crateIDs.contains(crate.persistentModelID)
            } set: { isIn in
                if isIn {
                    crateIDs.insert(crate.persistentModelID)
                } else {
                    crateIDs.remove(crate.persistentModelID)
                }
            })
        }
        Button("New crate") {
            name = ""
            isAdding = true
        }
        .alert("New crate", isPresented: $isAdding) {
            TextField("Name", text: $name)
            Button("Cancel", role: .cancel) {}
            Button("Add", action: add)
        }
        .problemAlert($problem)
    }

    private func add() {
        do {
            // It's saved straight away, which gives it the permanent ID used here.
            guard let crate = try Crate.add(named: name, in: context) else { return }
            crateIDs.insert(crate.persistentModelID)
        } catch {
            problem = String(localized: "The crate couldn't be added. \(error.localizedDescription)")
        }
    }
}
