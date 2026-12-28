import Foundation
import SwiftData

enum LibraryStore {
    /// Opens the library, creating it on first launch.
    /// - Parameter url: Where to keep it. Leave out for the app's own library.
    static func open(at url: URL? = nil) throws -> ModelContainer {
        let schema = Schema(versionedSchema: SchemaV1.self)
        // iCloud is off until issue #16. The models are already compatible with it.
        let configuration = if let url {
            ModelConfiguration(schema: schema, url: url, cloudKitDatabase: .none)
        } else {
            ModelConfiguration(schema: schema, cloudKitDatabase: .none)
        }
        return try ModelContainer(
            for: schema,
            migrationPlan: LibraryMigrationPlan.self,
            configurations: configuration
        )
    }
}
