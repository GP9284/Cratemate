import SwiftData

// The current version of each model. The rest of the app uses these names, so
// only this file has to change when a new schema version is added.
typealias Record = SchemaV1.Record
typealias Photo = SchemaV1.Photo
typealias Crate = SchemaV1.Crate
typealias Play = SchemaV1.Play

/// The first version of the library database.
///
/// Every model must stay compatible with iCloud sync: no unique constraints,
/// every property optional or with a default, and every relationship optional
/// with an inverse. `LibrarySchemaTests` checks this.
///
/// Once a version has shipped, don't edit it. Add a new one, and a stage to
/// `LibraryMigrationPlan`.
enum SchemaV1: VersionedSchema {
    static var versionIdentifier: Schema.Version { Schema.Version(1, 0, 0) }
    static var models: [any PersistentModel.Type] { [Record.self, Photo.self, Crate.self, Play.self] }
}

enum LibraryMigrationPlan: SchemaMigrationPlan {
    static var schemas: [any VersionedSchema.Type] { [SchemaV1.self] }
    static var stages: [MigrationStage] { [] }
}
