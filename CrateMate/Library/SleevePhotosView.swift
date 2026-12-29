import SwiftData
import SwiftUI

/// What to photograph from the record screen or the photo list.
struct ScanRequest: Identifiable {
    let id = UUID()
    /// What to photograph. Nil goes through everything.
    var step: ScanFlow.Step?
    /// Which side of the disc.
    var side: String?
    /// The photo the new one takes the place of.
    var replacing: PersistentIdentifier?

    /// - Parameter sides: The sides of the record's discs.
    func flow(sides: [String]) -> ScanFlow {
        // A photo can be of a side the record no longer says it has.
        let sides = side.map { sides.contains($0) ? sides : sides + [$0] } ?? sides
        // The disc on its own goes through every side.
        if step == .disc, side == nil, replacing == nil { return ScanFlow(sides: sides, startingAt: .disc) }
        var flow = ScanFlow(sides: sides)
        if let step { flow.add(step, side: side) }
        return flow
    }
}

extension View {
    /// Photographs what's asked for, and saves it to the record.
    func scansSleeve(_ request: Binding<ScanRequest?>, of record: Record, problem: Binding<String?>) -> some View {
        modifier(ScansSleeve(request: request, record: record, problem: problem))
    }
}

private struct ScansSleeve: ViewModifier {
    @Binding var request: ScanRequest?
    let record: Record
    @Binding var problem: String?

    @Environment(\.modelContext) private var context

    func body(content: Content) -> some View {
        content.fullScreenCover(item: $request) { request in
            ScanView(flow: request.flow(sides: record.sides)) { shots in
                do {
                    let scans = shots.map { Scan(subject: $0.subject, image: $0.image, discSide: $0.discSide) }
                    try record.add(scans, replacing: request.replacing, in: context)
                } catch {
                    problem = String(localized: "The photos couldn't be saved. \(error.localizedDescription)")
                }
            }
        }
    }
}

/// Every photo of a record, to replace, reorder or delete.
struct SleevePhotosView: View {
    let record: Record

    @State private var scan: ScanRequest?
    @State private var deleting: SleevePage?
    @State private var problem: String?
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let pages = SleevePage.all(of: record)
        NavigationStack {
            List {
                ForEach(PhotoSubject.allCases, id: \.self) { subject in
                    let alike = pages.filter { $0.subject == subject }
                    if !alike.isEmpty {
                        Section(SleeveView.title(for: subject)) {
                            ForEach(alike) { row($0) }
                                .onMove { source, destination in
                                    attempt { try record.movePhotos(subject, from: source, to: destination, in: context) }
                                }
                                // The disc's photos go in the order of its sides.
                                .moveDisabled(subject == .disc)
                        }
                    }
                }
                Section {
                    Button("Scan more", systemImage: "camera") { scan = ScanRequest() }
                } footer: {
                    if pages.contains(where: { $0.subject == .front }) {
                        Text("The first front photo is the record's cover.")
                    }
                }
            }
            .navigationTitle("Photos")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { EditButton() }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .confirmationDialog(
                "Delete this photo?",
                isPresented: Binding { deleting != nil } set: { if !$0 { deleting = nil } },
                titleVisibility: .visible, presenting: deleting
            ) { page in
                Button("Delete photo", role: .destructive) {
                    attempt { try record.deletePhoto(page.id, in: context) }
                }
            } message: { _ in
                Text("This can't be undone.")
            }
        }
        .scansSleeve($scan, of: record, problem: $problem)
        .problemAlert($problem)
    }

    private func row(_ page: SleevePage) -> some View {
        HStack(spacing: 14) {
            ThumbnailView(imageID: page.imageID) { Color.secondary.opacity(0.2) }
                .frame(width: 56, height: 56)
                .accessibilityHidden(true)
            Text(page.title)
            Spacer()
            Menu {
                Button("Replace", systemImage: "camera") { replace(page) }
                Button("Delete", systemImage: "trash", role: .destructive) { deleting = page }
            } label: {
                Image(systemName: "ellipsis.circle")
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel("Change \(page.title)")
        }
        .swipeActions(allowsFullSwipe: false) {
            Button("Delete", systemImage: "trash") { deleting = page }
                .tint(.red)
        }
    }

    private func replace(_ page: SleevePage) {
        scan = ScanRequest(step: ScanFlow.Step(page.subject), side: page.discSide, replacing: page.id)
    }

    private func attempt(_ change: () throws -> Void) {
        do {
            try change()
        } catch {
            problem = String(localized: "Your change couldn't be saved. \(error.localizedDescription)")
        }
    }
}

extension Record {
    /// Saves new photos. The first that matches `id`'s side takes that photo's place.
    func add(_ scans: [Scan], replacing id: PersistentIdentifier?, in context: ModelContext) throws {
        try context.saveOrUndo {
            var scans = scans
            if let photo = (photos ?? []).first(where: { $0.persistentModelID == id }),
               let index = scans.firstIndex(where: {
                   $0.subject == ScanFlow.Step(photo.subject).subject
                       && (photo.discSide == nil || $0.discSide == photo.discSide)
               }) {
                let scan = scans.remove(at: index)
                photo.setImage(scan.image)
                photo.discSide = scan.discSide
                photo.dateTaken = .now
            }
            add(scans)
        }
    }

    func deletePhoto(_ id: PersistentIdentifier, in context: ModelContext) throws {
        guard let photo = (photos ?? []).first(where: { $0.persistentModelID == id }) else { return }
        try context.saveOrUndo {
            // Taken out first, so no screen reads it once it's gone.
            photos?.removeAll { $0.persistentModelID == id }
            context.delete(photo)
        }
    }

    /// Reorders the photos of one side. The places are as `SleevePage.all` lists them.
    func movePhotos(_ subject: PhotoSubject, from source: IndexSet, to destination: Int, in context: ModelContext) throws {
        try context.saveOrUndo {
            let ordered = shareablePhotos
            var moved = ordered.filter { $0.subject == subject }
            moved.move(fromOffsets: source, toOffset: destination)
            var next = moved.makeIterator()
            let result = ordered.map { $0.subject == subject ? next.next() ?? $0 : $0 }
            for (order, photo) in result.enumerated() { photo.order = order }
        }
    }
}
