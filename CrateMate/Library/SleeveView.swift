import SwiftData
import SwiftUI

/// The sleeve on the record screen: front, back and inside, turned over with the buttons under it.
struct SleeveView: View {
    let record: Record
    let ink: Color
    let background: Color
    /// Asks to photograph a side that has no photo.
    let scan: (ScanFlow.Step) -> Void

    /// The side asked for, and the one on screen, which changes halfway through a turn.
    @State private var side: PhotoSubject
    @State private var shown: PhotoSubject
    @State private var angle = 0.0
    @State private var viewing: SleevePage?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    init(
        record: Record, ink: Color, background: Color, side: PhotoSubject = .front,
        scan: @escaping (ScanFlow.Step) -> Void
    ) {
        self.record = record
        self.ink = ink
        self.background = background
        self.scan = scan
        _side = State(initialValue: side)
        _shown = State(initialValue: side)
    }

    var body: some View {
        let sides = Self.sides(of: record)
        // A disc's photos can all be deleted while it's showing.
        let current = sides.contains(shown) ? shown : .front
        let pages = SleevePage.all(of: record).filter { $0.subject == current }
        VStack(spacing: 12) {
            Color.clear
                .aspectRatio(1, contentMode: .fit)
                .overlay { face(current, pages: pages) }
                .id(current)
                .transition(.opacity)
                .rotation3DEffect(.degrees(angle), axis: (x: 0, y: 1, z: 0), perspective: 0.4)
                .frame(maxWidth: 350)
            buttons(sides, current: current)
        }
        .frame(maxWidth: .infinity)
        .fullScreenCover(item: $viewing) { SleeveViewer(record: record, start: $0.id) }
    }

    /// Front, back, inside and disc are always offered. Anything else only once there's a photo of it.
    static func sides(of record: Record) -> [PhotoSubject] {
        let taken = Set(record.shareablePhotos.map(\.subject))
        return PhotoSubject.allCases.filter { [.front, .back, .inside, .disc].contains($0) || taken.contains($0) }
    }

    @ViewBuilder private func face(_ subject: PhotoSubject, pages: [SleevePage]) -> some View {
        if let first = pages.first {
            Button { viewing = first } label: {
                Group {
                    if subject == .front {
                        LargeCover(record: record)
                    } else {
                        SleevePhoto(imageID: first.imageID)
                    }
                }
                .shadow(color: .black.opacity(0.35), radius: 14, y: 10)
                .overlay(alignment: .bottomTrailing) { badge(count: pages.count) }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Self.name(of: subject, count: pages.count))
            .accessibilityHint("Opens it full screen")
        } else if subject == .front {
            // The made-up cover stands in until the front is photographed.
            LargeCover(record: record)
                .shadow(color: .black.opacity(0.35), radius: 14, y: 10)
                .overlay(alignment: .bottom) {
                    scanButton(.front).background(background, in: .capsule).padding(12)
                }
        } else {
            VStack(spacing: 14) {
                Text("No photo of the \(Self.word(for: subject)) yet")
                    .font(.text(size: 18, bold: true))
                    .multilineTextAlignment(.center)
                scanButton(ScanFlow.Step(subject))
            }
            .padding(16)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            // Round for the disc, square for the sleeve.
            .overlay {
                GeometryReader { space in
                    RoundedRectangle(cornerRadius: subject == .disc ? space.size.width / 2 : 6, style: .circular)
                        .strokeBorder(ink, style: StrokeStyle(lineWidth: 2, dash: [8, 6]))
                }
            }
            .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        }
    }

    private func scanButton(_ step: ScanFlow.Step) -> some View {
        Button { scan(step) } label: {
            Label("Scan the \(step.name.lowercased())", systemImage: "camera")
                .font(.text(size: 16, bold: true))
                .padding(.horizontal, 18)
                .frame(minHeight: 44)
                .overlay { Capsule().strokeBorder(ink, lineWidth: 2) }
                .contentShape(.capsule)
        }
        .buttonStyle(.plain)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    /// Shows that the photo opens, and how many there are.
    private func badge(count: Int) -> some View {
        HStack(spacing: 5) {
            Image(systemName: "arrow.up.left.and.arrow.down.right")
            if count > 1 { Text("\(count)") }
        }
        .font(.system(size: 14, weight: .bold))
        .foregroundStyle(.white)
        .padding(.horizontal, 10)
        .frame(height: 32)
        .background(.black.opacity(0.6), in: .capsule)
        .padding(10)
        .accessibilityHidden(true)
    }

    private func buttons(_ sides: [PhotoSubject], current: PhotoSubject) -> some View {
        HStack(spacing: 8) {
            ForEach(sides, id: \.self) { subject in
                let isOn = subject == current
                Button { turn(to: subject, in: sides) } label: {
                    Text(Self.title(for: subject))
                        .font(.text(size: 16, bold: true))
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                        .padding(.horizontal, 6)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .foregroundStyle(isOn ? background : ink)
                        .background(isOn ? ink : .clear, in: .capsule)
                        .overlay { Capsule().strokeBorder(ink, lineWidth: 2) }
                        .contentShape(.capsule)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isOn ? .isSelected : [])
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    private func turn(to new: PhotoSubject, in sides: [PhotoSubject]) {
        guard new != side else { return }
        let isForward = (sides.firstIndex(of: new) ?? 0) > (sides.firstIndex(of: side) ?? 0)
        side = new
        if reduceMotion {
            withAnimation(.easeInOut(duration: 0.25)) { shown = new }
            return
        }
        // Turns until it's edge on, changes, then turns the rest of the way.
        withAnimation(.easeIn(duration: 0.15)) {
            angle = isForward ? -90 : 90
        } completion: {
            shown = side
            angle = -angle
            withAnimation(.easeOut(duration: 0.15)) { angle = 0 }
        }
    }

    static func title(for subject: PhotoSubject) -> String {
        switch subject {
        case .front: String(localized: "Front")
        case .back: String(localized: "Back")
        case .inside: String(localized: "Inside")
        case .disc: String(localized: "Disc")
        case .other: String(localized: "Other")
        }
    }

    private static func word(for subject: PhotoSubject) -> String { title(for: subject).lowercased() }

    /// What VoiceOver calls the photo that's showing.
    static func name(of subject: PhotoSubject, count: Int) -> String {
        let name = switch subject {
        case .front: String(localized: "Front of the sleeve")
        case .back: String(localized: "Back of the sleeve")
        case .inside: String(localized: "Inside of the sleeve")
        case .disc: String(localized: "The disc")
        case .other: String(localized: "Other photo")
        }
        return count > 1 ? String(localized: "\(name), \(count) photos") : name
    }
}

/// One photo, as the screens show it. Holds copies, so it's safe to keep after the photo is deleted.
struct SleevePage: Identifiable, Equatable {
    let id: PersistentIdentifier
    let imageID: UUID
    let subject: PhotoSubject
    let discSide: String?
    /// Such as "Back", "Disc, side A" or "Inside, 2 of 3".
    let title: String

    static func all(of record: Record) -> [SleevePage] {
        let photos = record.shareablePhotos
        return photos.compactMap { photo in
            guard let imageID = photo.imageID else { return nil }
            let alike = photos.filter { $0.subject == photo.subject && $0.discSide == photo.discSide }
            let number = (alike.firstIndex { $0 === photo } ?? 0) + 1
            let title = alike.count > 1 ? String(localized: "\(photo.name), \(number) of \(alike.count)") : photo.name
            return SleevePage(
                id: photo.persistentModelID, imageID: imageID, subject: photo.subject,
                discSide: photo.discSide, title: title
            )
        }
    }
}

/// The front, sharp enough to fill the screen. Shows the small copy until that's loaded.
struct LargeCover: View {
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

/// Any other side, all of it, whatever its shape.
private struct SleevePhoto: View {
    let imageID: UUID

    @Environment(\.thumbnails) private var thumbnails
    @State private var loaded: (id: UUID, image: UIImage)?

    var body: some View {
        Group {
            if let loaded, loaded.id == imageID {
                Image(uiImage: loaded.image).resizable().scaledToFit()
            } else {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .task(id: imageID) {
            guard let image = await thumbnails?.largeImage(for: imageID) else { return }
            loaded = (imageID, image)
        }
    }
}
