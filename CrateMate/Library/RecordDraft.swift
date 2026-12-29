import Foundation
import SwiftData

/// The details being typed into the editor. Nothing reaches the library until it's saved.
struct RecordDraft: Equatable {
    enum Cover: Equatable {
        case unchanged
        case new(StoredImage)
        case removed
    }

    var title = ""
    var artist = ""
    var year = ""
    var label = ""
    var catalogueNumber = ""
    var format = ""
    var genres: [String] = []
    /// A genre that has been typed but not added to the list yet. Saving adds it.
    var newGenre = ""
    var notes = ""
    var barcode = ""
    var discCount = 1
    var sleeveCondition: Condition?
    var mediaCondition: Condition?
    var crateIDs: Set<PersistentIdentifier> = []
    var cover = Cover.unchanged
    /// Photos from scanning, to be added when the record is saved.
    var scans: [Scan] = []

    init() {}

    init(_ record: Record) {
        title = record.title
        artist = record.artist
        year = record.year.map(String.init) ?? ""
        label = record.label
        catalogueNumber = record.catalogueNumber
        format = record.format
        genres = record.genres
        notes = record.notes
        barcode = record.barcode
        discCount = record.discCount
        sleeveCondition = record.sleeveCondition
        mediaCondition = record.mediaCondition
        crateIDs = Set((record.crates ?? []).map(\.persistentModelID))
    }

    /// An empty year is fine. Anything else must be a four-digit year.
    var isYearValid: Bool {
        year.trimmed.isEmpty || Int(year.trimmed).map { (1000...9999).contains($0) } == true
    }

    var canSave: Bool {
        !title.trimmed.isEmpty && !artist.trimmed.isEmpty && isYearValid
    }

    mutating func addNewGenre() {
        let genre = newGenre.trimmed
        newGenre = ""
        guard !genre.isEmpty,
              !genres.contains(where: { $0.localizedCaseInsensitiveCompare(genre) == .orderedSame })
        else { return }
        genres.append(genre)
    }

    /// Saves to `record`, or to a new record if there isn't one. If saving fails, the library is left as it was.
    @discardableResult
    func save(to existing: Record?, in context: ModelContext) throws -> Record {
        let record = existing ?? Record(title: title, artist: artist)
        if existing == nil { context.insert(record) }
        do {
            try apply(to: record, in: context)
            try context.save()
        } catch {
            context.rollback()
            throw error
        }
        return record
    }

    private func apply(to record: Record, in context: ModelContext) throws {
        var draft = self
        draft.addNewGenre()

        record.title = title.trimmed
        record.artist = artist.trimmed
        record.year = Int(year.trimmed)
        record.label = label.trimmed
        record.catalogueNumber = catalogueNumber.trimmed
        record.format = format.trimmed
        record.genres = draft.genres
        record.notes = notes.trimmed
        record.barcode = barcode.trimmed
        record.discCount = discCount
        // Only when changed, so a condition from a newer version of the app isn't lost.
        if record.sleeveCondition != sleeveCondition { record.sleeveCondition = sleeveCondition }
        if record.mediaCondition != mediaCondition { record.mediaCondition = mediaCondition }

        record.crates = try context.fetch(FetchDescriptor<Crate>()).filter { crateIDs.contains($0.persistentModelID) }

        switch cover {
        case .unchanged:
            break
        case .new(let image):
            if let photo = record.cover {
                photo.setImage(image)
            } else {
                record.photos = (record.photos ?? []) + [Photo(subject: .front, image: image)]
            }
        case .removed:
            if let photo = record.cover { context.delete(photo) }
        }
        // After the cover, so a chosen cover stays in front of a scanned one.
        record.add(scans)
    }
}

/// A scanned photo that hasn't been saved yet.
struct Scan: Equatable {
    let subject: PhotoSubject
    let image: StoredImage
}

extension Record {
    /// Adds photos after the ones there already. A front becomes the cover if there isn't one.
    func add(_ scans: [Scan]) {
        var order = (photos ?? []).map(\.order).max() ?? -1
        for scan in scans {
            order += 1
            photos = (photos ?? []) + [Photo(subject: scan.subject, image: scan.image, order: order, dateTaken: .now)]
        }
    }

    /// Such as "Front, back, 2 inside". Empty when there's no more than a cover.
    var photoSummary: String {
        let photos = shareablePhotos
        guard photos.count > 1 || photos.contains(where: { $0.subject != .front }) else { return "" }
        let words = PhotoSubject.allCases.compactMap { subject -> String? in
            let count = photos.filter { $0.subject == subject }.count
            guard count > 0 else { return nil }
            let name = switch subject {
            case .front: String(localized: "front")
            case .back: String(localized: "back")
            case .inside: String(localized: "inside")
            case .disc: String(localized: "disc")
            case .other: String(localized: "other")
            }
            return count == 1 ? name : "\(count) \(name)"
        }
        let list = words.joined(separator: ", ")
        return list.prefix(1).uppercased() + list.dropFirst()
    }
}

extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
