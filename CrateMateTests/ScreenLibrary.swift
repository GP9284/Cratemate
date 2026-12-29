import SwiftData
@testable import CrateMate

/// Libraries for tests that show screens.
///
/// A screen can go on listening for changes for a while after its window closes, and SwiftData
/// crashes if its library has gone by then. The app's own library is always open, so these are too.
@MainActor
enum ScreenLibrary {
    private static var open: [ModelContainer] = []

    static func make() throws -> ModelContainer {
        let schema = Schema(versionedSchema: SchemaV1.self)
        let container = try ModelContainer(
            for: schema,
            configurations: ModelConfiguration(schema: schema, isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        )
        keep(container)
        return container
    }

    static func keep(_ container: ModelContainer) {
        open.append(container)
    }
}
