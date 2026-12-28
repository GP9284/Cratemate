import Foundation
import SwiftData

extension SchemaV1 {
    /// A named group of records. A record can be in several crates.
    @Model
    final class Crate {
        var name: String = ""
        /// Position in the user's list of crates.
        var order: Int = 0

        @Relationship(deleteRule: .nullify, inverse: \Record.crates)
        var records: [Record]? = []

        init(name: String, order: Int = 0) {
            self.name = name
            self.order = order
        }
    }
}
