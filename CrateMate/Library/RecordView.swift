import SwiftData
import SwiftUI

/// A record pulled out of the library, on a background taken from its cover.
struct RecordView: View {
    let record: Record
    /// Closes this screen, then deletes the record. Its details can't be read once it's gone.
    let delete: () -> Void

    @State private var isEditing = false
    @State private var isChoosingCrates = false
    @State private var isConfirmingDelete = false
    @State private var isSharing = false
    @State private var isScanning = false
    @State private var problem: String?
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let color = CoverView.color(of: record)
        VStack(spacing: 0) {
            buttons(ink: color.ink)
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    LargeCover(record: record)
                        .frame(maxWidth: 350)
                        .shadow(color: .black.opacity(0.35), radius: 14, y: 10)
                        .frame(maxWidth: .infinity)
                    title
                    RatingStars(record: record)
                    PlayButtons(record: record, color: color)
                    // Value goes here, in its own issue.
                    details(ink: color.ink)
                }
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 24)
            }
        }
        .foregroundStyle(color.ink)
        .background(color.color)
        // Keeps the clock readable on this colour.
        .preferredColorScheme(color.ink == .white ? .dark : .light)
        .accessibilityAction(.escape) { dismiss() }
        .sheet(isPresented: $isEditing) { RecordEditor(record: record) }
        .sheet(isPresented: $isChoosingCrates) { RecordCratesView(record: record) }
        .sheet(isPresented: $isSharing) { ShareRecordView(record: record) }
        .fullScreenCover(isPresented: $isScanning) {
            ScanView { shots in addScans(shots) }
        }
        .problemAlert($problem)
    }

    private func buttons(ink: Color) -> some View {
        HStack {
            Button { dismiss() } label: {
                Label("Back to library", systemImage: "chevron.left")
                    .font(.text(size: 16, bold: true))
                    .lineLimit(1)
                    .padding(.leading, 12)
                    .padding(.trailing, 18)
                    .frame(minHeight: 44)
                    .overlay { Capsule().strokeBorder(ink, lineWidth: 2) }
                    .contentShape(.capsule)
            }
            .buttonStyle(.plain)
            Spacer()
            Button { isSharing = true } label: {
                Image(systemName: "square.and.arrow.up")
                    .font(.system(size: 18, weight: .bold))
                    .frame(width: 44, height: 44)
                    .overlay { Circle().strokeBorder(ink, lineWidth: 2) }
                    .contentShape(.circle)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Share")
            Menu {
                Button("Edit", systemImage: "pencil") { isEditing = true }
                Button("Choose crates", systemImage: "shippingbox") { isChoosingCrates = true }
                Button("Scan sleeve", systemImage: "camera") { isScanning = true }
                Divider()
                Button("Delete record", systemImage: "trash", role: .destructive) { isConfirmingDelete = true }
            } label: {
                Image(systemName: "ellipsis")
                    .font(.system(size: 18, weight: .bold))
                    .foregroundStyle(ink)
                    .frame(width: 44, height: 44)
                    .overlay { Circle().strokeBorder(ink, lineWidth: 2) }
                    .contentShape(.circle)
            }
            .accessibilityLabel("More")
            .confirmationDialog(
                "Delete “\(record.title)”?", isPresented: $isConfirmingDelete, titleVisibility: .visible
            ) {
                Button("Delete record", role: .destructive, action: delete)
            } message: {
                Text("Its photos are deleted too. This can't be undone. Your play history is kept.")
            }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 10)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    private func addScans(_ shots: [ScanFlow.Shot]) {
        do {
            try context.saveOrUndo { record.add(shots.map { Scan(subject: $0.subject, image: $0.image) }) }
        } catch {
            problem = String(localized: "The photos couldn't be saved. \(error.localizedDescription)")
        }
    }

    private var title: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(record.title)
                .font(.title(size: 44))
                .accessibilityAddTraits(.isHeader)
            Text(record.year.map { "\(record.artist), \(String($0))" } ?? record.artist)
                .font(.text(size: 19, bold: true))
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder private func details(ink: Color) -> some View {
        let plays = RecordDetail.plays(of: record)
        if !plays.isEmpty {
            line(ink)
            grid(plays)
        }
        let details = RecordDetail.all(for: record)
        if !details.isEmpty {
            line(ink)
            grid(details)
        }
        if !record.notes.isEmpty {
            line(ink)
            VStack(alignment: .leading, spacing: 4) {
                Text("Notes").font(.text(size: 15))
                Text(record.notes).font(.text(size: 18))
            }
            .accessibilityElement(children: .combine)
        }
    }

    private func grid(_ details: [RecordDetail]) -> some View {
        LazyVGrid(
            columns: Array(
                repeating: GridItem(.flexible(), spacing: 16, alignment: .topLeading),
                count: typeSize.isAccessibilitySize ? 1 : 2
            ),
            alignment: .leading, spacing: 16
        ) {
            ForEach(details) { detail in
                VStack(alignment: .leading, spacing: 2) {
                    Text(detail.name).font(.text(size: 15))
                    Text(detail.value).font(.text(size: 18, bold: true))
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func line(_ ink: Color) -> some View {
        ink.frame(height: 2).accessibilityHidden(true)
    }
}

/// One line of a record's details. Anything that hasn't been filled in is left out.
struct RecordDetail: Identifiable, Equatable {
    let name: String
    let value: String
    var id: String { name }

    static func all(for record: Record) -> [RecordDetail] {
        let crates = (record.crates ?? []).sorted { ($0.order, $0.name) < ($1.order, $1.name) }.map(\.name)
        return [
            RecordDetail(name: String(localized: "Record condition"), value: record.mediaCondition?.name ?? ""),
            RecordDetail(name: String(localized: "Sleeve condition"), value: record.sleeveCondition?.name ?? ""),
            RecordDetail(name: String(localized: "Label"), value: record.label),
            RecordDetail(name: String(localized: "Catalogue number"), value: record.catalogueNumber),
            RecordDetail(name: String(localized: "Format"), value: record.format),
            RecordDetail(name: String(localized: "Discs"), value: record.discCount > 1 ? "\(record.discCount)" : ""),
            RecordDetail(name: String(localized: "Genres"), value: record.genres.joined(separator: ", ")),
            RecordDetail(name: String(localized: "Barcode"), value: record.barcode),
            RecordDetail(name: String(localized: "Crates"), value: crates.joined(separator: ", ")),
            RecordDetail(name: String(localized: "Photos"), value: record.photoSummary),
        ].filter { !$0.value.isEmpty }
    }

    /// Empty until the record has been played.
    static func plays(of record: Record) -> [RecordDetail] {
        let counts = PlayCounts(of: record)
        guard let last = counts.last else { return [] }
        return [
            RecordDetail(name: String(localized: "Plays"), value: "\(counts.total)"),
            RecordDetail(name: String(localized: "Last played"), value: last.formatted(date: .abbreviated, time: .omitted)),
        ] + counts.sides.map { RecordDetail(name: String(localized: "Side \($0.name)"), value: "\($0.count)") }
    }
}

/// The cover, sharp enough to fill the screen. Shows the small copy until that's loaded.
private struct LargeCover: View {
    let record: Record

    @Environment(\.thumbnails) private var thumbnails
    @State private var loaded: (id: UUID, image: UIImage)?

    var body: some View {
        let imageID = record.cover?.imageID
        CoverView(record: record)
            .overlay {
                if let loaded, loaded.id == imageID {
                    Image(uiImage: loaded.image)
                        .resizable()
                        .scaledToFill()
                }
            }
            .clipped()
            // The title is read out below.
            .accessibilityHidden(true)
            .task(id: imageID) {
                guard let imageID, let image = await thumbnails?.largeImage(for: imageID) else { return }
                loaded = (imageID, image)
            }
    }
}

/// Moves a record in and out of crates. Each change is saved straight away.
private struct RecordCratesView: View {
    let record: Record

    @State private var problem: String?
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                CrateToggles(crateIDs: Binding {
                    Set((record.crates ?? []).map(\.persistentModelID))
                } set: { ids in
                    do {
                        try record.setCrates(ids, in: context)
                    } catch {
                        problem = String(localized: "Your change couldn't be saved. \(error.localizedDescription)")
                    }
                })
            }
            .navigationTitle("Crates")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .problemAlert($problem)
    }
}

extension View {
    /// Grows a cover into the record screen, and back again. Without this, the screen slides up.
    func opensRecord(_ record: Record) -> some View { modifier(OpensRecord(id: record.persistentModelID)) }

    func problemAlert(_ problem: Binding<String?>) -> some View {
        alert(
            "Something went wrong",
            isPresented: Binding { problem.wrappedValue != nil } set: { if !$0 { problem.wrappedValue = nil } },
            presenting: problem.wrappedValue
        ) { _ in
            Button("OK") {}
        } message: {
            Text($0)
        }
    }
}

private struct OpensRecord: ViewModifier {
    let id: PersistentIdentifier
    @Environment(\.recordTransition) private var namespace

    func body(content: Content) -> some View {
        if let namespace {
            content.matchedTransitionSource(id: id, in: namespace)
        } else {
            content
        }
    }
}

extension EnvironmentValues {
    /// Links the covers in the library to the record screen.
    @Entry var recordTransition: Namespace.ID?
}
