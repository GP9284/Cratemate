import SwiftData
import SwiftUI

/// Changes to crates. Each is saved straight away, or undone if saving fails.
extension Crate {
    /// Adds a crate at the end of the list. Returns `nil` if the name is blank.
    @discardableResult
    static func add(named name: String, in context: ModelContext) throws -> Crate? {
        guard !name.trimmed.isEmpty else { return nil }
        let last = try context.fetch(FetchDescriptor<Crate>()).map(\.order).max() ?? -1
        let crate = Crate(name: name.trimmed, order: last + 1)
        try context.saveOrUndo { context.insert(crate) }
        return crate
    }

    /// Does nothing if the new name is blank.
    func rename(to name: String, in context: ModelContext) throws {
        guard !name.trimmed.isEmpty else { return }
        try context.saveOrUndo { self.name = name.trimmed }
    }

    /// Deletes the crate. Its records stay in the library.
    func deleteFromLibrary(in context: ModelContext) throws {
        try context.saveOrUndo { context.delete(self) }
    }

    /// - Parameter crates: Every crate, in the order shown.
    static func move(_ crates: [Crate], from source: IndexSet, to destination: Int, in context: ModelContext) throws {
        var moved = crates
        moved.move(fromOffsets: source, toOffset: destination)
        try context.saveOrUndo {
            for (order, crate) in moved.enumerated() where crate.order != order { crate.order = order }
        }
    }

    func setContains(_ isIn: Bool, _ record: Record, in context: ModelContext) throws {
        try context.saveOrUndo {
            var crates = (record.crates ?? []).filter { $0.persistentModelID != persistentModelID }
            if isIn { crates.append(self) }
            record.crates = crates
        }
    }
}

extension Record {
    /// Puts the record in these crates, and no others.
    func setCrates(_ ids: Set<PersistentIdentifier>, in context: ModelContext) throws {
        let crates = try context.fetch(FetchDescriptor<Crate>()).filter { ids.contains($0.persistentModelID) }
        try context.saveOrUndo { self.crates = crates }
    }
}

extension ModelContext {
    func saveOrUndo(_ change: () -> Void) throws {
        change()
        do {
            try save()
        } catch {
            rollback()
            throw error
        }
    }
}
