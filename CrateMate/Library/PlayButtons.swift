import SwiftData
import SwiftUI

/// Logs a play in one tap, then offers to undo or change it. Below it is how often the record's been played.
struct PlayButtons: View {
    let record: Record
    let color: MainColor

    /// The play logged since the record was opened.
    @State private var loggedID: PersistentIdentifier?
    @State private var sheet: Sheet?
    @State private var problem: String?
    @Environment(\.modelContext) private var context

    init(record: Record, color: MainColor, logged: Play? = nil) {
        self.record = record
        self.color = color
        _loggedID = State(initialValue: logged?.persistentModelID)
    }

    private enum Sheet: Identifiable {
        case add
        case edit(Play)
        case history

        var id: AnyHashable {
            switch self {
            case .add: "add"
            case .edit(let play): play.persistentModelID
            case .history: "history"
            }
        }
    }

    var body: some View {
        // Looked up each time, as it may have been deleted from the history.
        let logged = record.plays?.first { $0.persistentModelID == loggedID }
        VStack(alignment: .leading, spacing: 12) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) { buttons(logged) }
                VStack(spacing: 10) { buttons(logged) }
            }
            if let logged {
                HStack {
                    Text("Logged: \(Play.name(of: logged.sides))")
                        .font(.text(size: 16))
                    Spacer()
                    Button { undo(logged) } label: {
                        Text("Undo")
                            .font(.text(size: 16, bold: true))
                            .underline()
                            .frame(minWidth: 44, minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Undo play")
                }
            }
            if record.plays?.isEmpty == false {
                Button { sheet = .history } label: {
                    HStack {
                        Text("Play history").font(.text(size: 16, bold: true))
                        Spacer()
                        Image(systemName: "chevron.right").font(.system(size: 14, weight: .bold))
                    }
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .sensoryFeedback(.success, trigger: loggedID) { _, new in new != nil }
        .sheet(item: $sheet) { sheet in
            switch sheet {
            case .add: PlayEditor(record: record) { loggedID = $0.persistentModelID }
            case .edit(let play): PlayEditor(play: play)
            case .history: PlayHistoryView(record: record)
            }
        }
        .problemAlert($problem)
    }

    @ViewBuilder private func buttons(_ logged: Play?) -> some View {
        // Switched off once it's logged, so a double tap doesn't count twice.
        Button(action: log) {
            Label(logged == nil ? "Played it" : "Played", systemImage: logged == nil ? "play.fill" : "checkmark")
                .font(.text(size: 18, bold: true))
                .lineLimit(1)
                .padding(.horizontal, 18)
                .frame(maxWidth: .infinity, minHeight: 56)
                .foregroundStyle(color.color)
                .background(color.ink, in: .capsule)
                .contentShape(.capsule)
        }
        .buttonStyle(.plain)
        .disabled(logged != nil)
        .accessibilityHint("Logs every side, for today")
        Button { sheet = logged.map(Sheet.edit) ?? .add } label: {
            Text(logged == nil ? "Choose sides" : "Change")
                .font(.text(size: 18, bold: true))
                .lineLimit(1)
                .padding(.horizontal, 18)
                .frame(maxWidth: .infinity, minHeight: 56)
                .overlay { Capsule().strokeBorder(color.ink, lineWidth: 2) }
                .contentShape(.capsule)
        }
        .buttonStyle(.plain)
    }

    private func log() {
        do {
            loggedID = try record.logPlay(of: Set(record.sides), in: context).persistentModelID
        } catch {
            problem = String(localized: "The play couldn't be saved. \(error.localizedDescription)")
        }
    }

    private func undo(_ play: Play) {
        do {
            try play.deleteFromHistory(in: context)
            loggedID = nil
        } catch {
            problem = String(localized: "The play couldn't be deleted. \(error.localizedDescription)")
        }
    }
}
