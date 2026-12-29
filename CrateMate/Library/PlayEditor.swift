import SwiftData
import SwiftUI

/// Logs a play with a choice of sides and date, or changes one.
struct PlayEditor: View {
    private let record: Record?
    private let play: Play?
    private let title: String
    private let offered: [String]
    private let saved: (Play) -> Void

    @State private var date: Date
    @State private var sides: Set<String>
    @State private var isConfirmingDelete = false
    @State private var problem: String?
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    /// Adds a play.
    init(record: Record, saved: @escaping (Play) -> Void = { _ in }) {
        self.record = record
        play = nil
        title = record.title
        offered = record.sides
        self.saved = saved
        _date = State(initialValue: .now)
        _sides = State(initialValue: Set(record.sides))
    }

    /// Changes a play. Its record may have been deleted.
    init(play: Play) {
        // The sheet is made again while it closes after deleting its play.
        guard !play.isGone else {
            record = nil
            self.play = play
            title = ""
            offered = []
            saved = { _ in }
            _date = State(initialValue: .now)
            _sides = State(initialValue: [])
            return
        }
        record = play.record
        self.play = play
        title = play.shownTitle
        // Sides that were played stay, even if the number of discs has changed.
        offered = Set(play.sides + (play.record?.sides ?? [])).sorted()
        saved = { _ in }
        _date = State(initialValue: play.date)
        _sides = State(initialValue: Set(play.sides))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    ForEach(offered, id: \.self) { side in
                        Toggle("Side \(side)", isOn: Binding {
                            sides.contains(side)
                        } set: { isOn in
                            if isOn { sides.insert(side) } else { sides.remove(side) }
                        })
                    }
                } header: {
                    Text(title)
                } footer: {
                    if sides.isEmpty { Text("Choose at least one side.") }
                }
                DatePicker("Date", selection: $date, in: ...max(date, .now), displayedComponents: .date)
                if play != nil {
                    Button("Delete play", role: .destructive) { isConfirmingDelete = true }
                        .confirmationDialog(
                            "Delete this play?", isPresented: $isConfirmingDelete, titleVisibility: .visible
                        ) {
                            Button("Delete play", role: .destructive, action: delete)
                        }
                }
            }
            .navigationTitle(play == nil ? "Log a play" : "Edit play")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save).disabled(sides.isEmpty)
                }
            }
        }
        .problemAlert($problem)
    }

    private func save() {
        do {
            if let play {
                try play.change(date: date, sides: sides, in: context)
            } else if let record {
                saved(try record.logPlay(of: sides, on: date, in: context))
            }
            dismiss()
        } catch {
            problem = String(localized: "The play couldn't be saved. \(error.localizedDescription)")
        }
    }

    private func delete() {
        do {
            try play?.deleteFromHistory(in: context)
            dismiss()
        } catch {
            problem = String(localized: "The play couldn't be deleted. \(error.localizedDescription)")
        }
    }
}
