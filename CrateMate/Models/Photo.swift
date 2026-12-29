import Foundation
import SwiftData

/// What a photo shows. The raw values are saved, so don't change them.
enum PhotoSubject: String, CaseIterable, Sendable {
    case front
    case back
    /// Gatefolds, inner sleeves and inserts.
    case inside
    case disc
    case other
}

extension SchemaV1 {
    @Model
    final class Photo {
        /// Use `subject`. Kept as text so values from newer app versions survive.
        var subjectCode: String = "other"
        /// Which side of the vinyl this is, such as A or B. Only for disc photos.
        var discSide: String?
        /// Position among the record's photos.
        var order: Int = 0
        var dateTaken: Date?

        /// Set with `setImage`.
        @Attribute(.externalStorage)
        private(set) var imageData: Data?
        /// Changes whenever the image does, so an old thumbnail is never shown for a new image.
        private(set) var imageID: UUID?
        /// Use `mainColor`. Worked out once, when the image is set.
        private(set) var mainColorCode: Int?

        var record: Record?

        init(subject: PhotoSubject, image: StoredImage?, order: Int = 0, discSide: String? = nil, dateTaken: Date? = nil) {
            self.subjectCode = subject.rawValue
            self.imageData = image?.data
            self.imageID = image.map { _ in UUID() }
            self.mainColorCode = image?.mainColor?.rawValue
            self.order = order
            self.discSide = discSide
            self.dateTaken = dateTaken
        }

        func setImage(_ image: StoredImage?) {
            imageData = image?.data
            imageID = image.map { _ in UUID() }
            mainColorCode = image?.mainColor?.rawValue
        }
    }
}

extension Photo {
    /// Deleted. Reading anything saved in a deleted photo can crash.
    var isGone: Bool { isDeleted || modelContext == nil }

    /// The most common colour in the image.
    var mainColor: MainColor? { mainColorCode.map(MainColor.init) }

    var subject: PhotoSubject {
        get { PhotoSubject(rawValue: subjectCode) ?? .other }
        set { subjectCode = newValue.rawValue }
    }
}
