import SwiftData
import Testing
@testable import CrateMate

/// iCloud sync refuses to start if a model breaks one of these rules.
struct LibrarySchemaTests {
    private let entities = Schema(versionedSchema: SchemaV1.self).entities

    @Test func containsEveryModel() {
        #expect(Set(entities.map(\.name)) == ["Record", "Photo", "Crate", "Play"])
    }

    @Test func attributesWorkWithICloud() {
        for entity in entities {
            #expect(entity.uniquenessConstraints.isEmpty, "\(entity.name)")
            for attribute in entity.attributes {
                let name = "\(entity.name).\(attribute.name)"
                #expect(!attribute.isUnique, "\(name) is unique")
                #expect(attribute.isOptional || attribute.defaultValue != nil, "\(name) needs a default")
            }
        }
    }

    @Test func relationshipsWorkWithICloud() {
        for entity in entities {
            #expect(!entity.relationships.isEmpty, "\(entity.name)")
            for relationship in entity.relationships {
                let name = "\(entity.name).\(relationship.name)"
                #expect(relationship.isOptional, "\(name) must be optional")
                #expect(relationship.inverseName != nil, "\(name) needs an inverse")
                #expect(relationship.deleteRule != .deny, "\(name) can't deny deletes")
            }
        }
    }
}
