import PhotosUI
import SwiftData
import SwiftUI

/// Adds a record, or edits one that's already in the library.
struct RecordEditor: View {
    private let record: Record?
    private let original: RecordDraft
    private let savedCoverID: UUID?

    @State private var draft: RecordDraft
    @State private var pickedPhoto: PhotosPickerItem?
    @State private var newCover: UIImage?
    @State private var isLoadingCover = false
    @State private var isAddingCrate = false
    @State private var newCrateName = ""
    @State private var isConfirmingDiscard = false
    @State private var isConfirmingDelete = false
    @State private var problem: String?

    @Query(sort: [SortDescriptor(\Crate.order), SortDescriptor(\Crate.name)]) private var crates: [Crate]
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    /// What the form starts with.
    static func draft(for record: Record?, in crate: Crate?) -> RecordDraft {
        if let record { return RecordDraft(record) }
        var draft = RecordDraft()
        if let crate { draft.crateIDs = [crate.persistentModelID] }
        return draft
    }

    /// - Parameters:
    ///   - record: The record to edit. Leave out to add a new one.
    ///   - crate: Where a new record goes, unless it's switched off before saving.
    init(record: Record? = nil, crate: Crate? = nil) {
        let draft = Self.draft(for: record, in: crate)
        self.record = record
        original = draft
        savedCoverID = record?.cover?.imageID
        _draft = State(initialValue: draft)
    }

    private var hasChanges: Bool { draft != original || isLoadingCover }

    var body: some View {
        NavigationStack {
            Form {
                coverSection
                Section {
                    TextField("Artist", text: $draft.artist)
                        .textInputAutocapitalization(.words)
                    TextField("Title", text: $draft.title)
                        .textInputAutocapitalization(.words)
                } footer: {
                    Text("Only the artist and title are needed. You can add the rest later.")
                }
                detailsSection
                genresSection
                conditionSection
                cratesSection
                Section("Notes") {
                    TextField("Notes", text: $draft.notes, axis: .vertical)
                        .lineLimit(3...)
                }
                if record != nil {
                    Button("Delete record", role: .destructive) { isConfirmingDelete = true }
                        .confirmationDialog(
                            "Delete “\(original.title)”?", isPresented: $isConfirmingDelete, titleVisibility: .visible
                        ) {
                            Button("Delete record", role: .destructive, action: delete)
                        } message: {
                            Text("Its photos are deleted too. This can't be undone.")
                        }
                }
            }
            .navigationTitle(record == nil ? "Add record" : "Edit record")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        if hasChanges { isConfirmingDiscard = true } else { dismiss() }
                    }
                    .confirmationDialog(
                        "Discard your changes?", isPresented: $isConfirmingDiscard, titleVisibility: .visible
                    ) {
                        Button("Discard changes", role: .destructive) { dismiss() }
                        Button("Keep editing", role: .cancel) {}
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save)
                        .disabled(!draft.canSave || isLoadingCover)
                }
            }
        }
        // Swiping down can't show a warning, so it's off while there's something to lose.
        .interactiveDismissDisabled(hasChanges)
        .task(id: pickedPhoto) { await loadPickedPhoto() }
        .alert("New crate", isPresented: $isAddingCrate) {
            TextField("Name", text: $newCrateName)
            Button("Cancel", role: .cancel) {}
            Button("Add", action: addCrate)
        }
        .alert(
            "Something went wrong",
            isPresented: Binding(get: { problem != nil }, set: { if !$0 { problem = nil } }),
            presenting: problem
        ) { _ in
            Button("OK") {}
        } message: {
            Text($0)
        }
    }

    // MARK: Sections

    private var hasCover: Bool {
        switch draft.cover {
        case .unchanged: savedCoverID != nil
        case .new: true
        case .removed: false
        }
    }

    private var coverSection: some View {
        Section {
            cover
                .frame(width: 180, height: 180)
                .frame(maxWidth: .infinity)
                .accessibilityHidden(true)
            PhotosPicker(hasCover ? "Change cover" : "Choose a cover", selection: $pickedPhoto, matching: .images)
            if hasCover {
                Button("Remove cover", role: .destructive) {
                    pickedPhoto = nil
                    newCover = nil
                    draft.cover = savedCoverID == nil ? .unchanged : .removed
                }
            }
        }
    }

    @ViewBuilder private var cover: some View {
        if isLoadingCover {
            ProgressView()
        } else if case .new = draft.cover, let newCover {
            Image(uiImage: newCover)
                .resizable()
                .scaledToFit()
        } else {
            ThumbnailView(imageID: draft.cover == .unchanged ? savedCoverID : nil) { CoverPlaceholder() }
        }
    }

    private var detailsSection: some View {
        Section {
            TextField("Year", text: $draft.year)
                .keyboardType(.numberPad)
            TextField("Label", text: $draft.label)
            TextField("Catalogue number", text: $draft.catalogueNumber)
                .textInputAutocapitalization(.characters)
                .autocorrectionDisabled()
            TextField("Format, such as LP or 7-inch", text: $draft.format)
            TextField("Barcode", text: $draft.barcode)
                .keyboardType(.numberPad)
        } header: {
            Text("Details")
        } footer: {
            if !draft.isYearValid {
                Text("Enter the year as four digits, such as 1979.")
                    .foregroundStyle(.red)
            }
        }
    }

    private var genresSection: some View {
        Section("Genres") {
            ForEach(draft.genres, id: \.self) { Text($0) }
                .onDelete { draft.genres.remove(atOffsets: $0) }
            TextField("Add a genre", text: $draft.newGenre)
                .textInputAutocapitalization(.words)
                .onSubmit { draft.addNewGenre() }
        }
    }

    private var conditionSection: some View {
        Section("Condition") {
            conditionPicker("Record", choices: Condition.mediaGrades, selection: $draft.mediaCondition)
            conditionPicker("Sleeve", choices: Condition.allCases, selection: $draft.sleeveCondition)
        }
    }

    private func conditionPicker(
        _ title: LocalizedStringKey, choices: [Condition], selection: Binding<Condition?>
    ) -> some View {
        Picker(title, selection: selection) {
            Text("Not graded").tag(Condition?.none)
            ForEach(choices, id: \.self) { Text($0.name).tag(Optional($0)) }
        }
    }

    private var cratesSection: some View {
        Section("Crates") {
            ForEach(crates) { crate in
                Toggle(crate.name, isOn: Binding(
                    get: { draft.crateIDs.contains(crate.persistentModelID) },
                    set: { isIn in
                        if isIn {
                            draft.crateIDs.insert(crate.persistentModelID)
                        } else {
                            draft.crateIDs.remove(crate.persistentModelID)
                        }
                    }
                ))
            }
            Button("New crate") {
                newCrateName = ""
                isAddingCrate = true
            }
        }
    }

    // MARK: Actions

    private func loadPickedPhoto() async {
        guard let pickedPhoto else {
            isLoadingCover = false
            return
        }
        isLoadingCover = true
        // When another photo was picked, its own load decides when this ends.
        defer { if !Task.isCancelled { isLoadingCover = false } }
        do {
            guard let data = try await pickedPhoto.loadTransferable(type: Data.self) else {
                throw StoredImage.Failure.unreadable
            }
            let image = try await StoredImage(compressing: data)
            let preview = try await image.preview(maxPixels: ThumbnailStore.maxPixels)
            // Another photo was picked, or the cover was removed, while this one loaded.
            guard !Task.isCancelled else { return }
            newCover = preview
            draft.cover = .new(image)
        } catch {
            guard !Task.isCancelled else { return }
            problem = String(localized: "That photo couldn't be used. Try another one.")
        }
        // Lets the same photo be picked again.
        self.pickedPhoto = nil
    }

    private func addCrate() {
        do {
            // It's saved straight away, so the draft can remember its permanent ID.
            guard let crate = try Crate.add(named: newCrateName, in: context) else { return }
            draft.crateIDs.insert(crate.persistentModelID)
        } catch {
            problem = String(localized: "The crate couldn't be added. \(error.localizedDescription)")
        }
    }

    private func save() {
        do {
            try draft.save(to: record, in: context)
            dismiss()
        } catch {
            problem = String(localized: "The record couldn't be saved. \(error.localizedDescription)")
        }
    }

    private func delete() {
        guard let record else { return }
        do {
            try record.deleteFromLibrary(in: context)
            dismiss()
        } catch {
            problem = String(localized: "The record couldn't be deleted. \(error.localizedDescription)")
        }
    }
}

#Preview {
    RecordEditor()
        .modelContainer(for: Record.self, inMemory: true)
}
