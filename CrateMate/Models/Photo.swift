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

        @Attribute(.externalStorage)
        var imageData: Data?

        var record: Record?

        init(subject: PhotoSubject, imageData: Data?, order: Int = 0, discSide: String? = nil, dateTaken: Date? = nil) {
            self.subjectCode = subject.rawValue
            self.imageData = imageData
            self.order = order
            self.discSide = discSide
            self.dateTaken = dateTaken
        }
    }
}

extension Photo {
    var subject: PhotoSubject {
        get { PhotoSubject(rawValue: subjectCode) ?? .other }
        set { subjectCode = newValue.rawValue }
    }
}
