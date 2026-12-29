import SwiftData
import SwiftUI

/// The title, the switch between views, and the controls for the current one.
struct LibraryHeader: View {
    let crates: [Crate]
    /// The crate being looked at, or `nil` for every record.
    let crate: Crate?
    /// Every record there is to look through, before searching and filtering.
    let records: [Record]
    let resultCount: Int
    @Binding var crateID: PersistentIdentifier?
    @Binding var mode: LibraryMode
    @Binding var sort: LibrarySort
    @Binding var columns: Int
    @Binding var filter: LibraryFilter
    @Binding var isSearching: Bool
    let show: (LibrarySheet) -> Void
    let review: () -> Void

    @FocusState private var isTyping: Bool

    private var colors: LibraryColors { mode.colors }

    var body: some View {
        VStack(spacing: 8) {
            if isSearching {
                searchField
            } else {
                HStack(spacing: 8) {
                    crateMenu
                    Spacer(minLength: 0)
                    if !records.isEmpty {
                        roundButton("Search", systemImage: "magnifyingglass") {
                            isSearching = true
                            isTyping = true
                        }
                        filterMenu
                    }
                    roundButton("Add a record", systemImage: "plus") { show(.add) }
                }
            }
            if !records.isEmpty {
                modeSwitch
                if mode == .wall { wallControls }
                if filter.isActive { results }
            }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 10)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    /// The title. Tapping it chooses what to look at.
    private var crateMenu: some View {
        Menu {
            Picker("Show", selection: $crateID) {
                Text("All records").tag(PersistentIdentifier?.none)
                ForEach(crates) { Text($0.name).tag(Optional($0.persistentModelID)) }
            }
            .pickerStyle(.inline)
            Divider()
            if let crate {
                Button("Choose records for this crate", systemImage: "checklist") { show(.chooseRecords(crate)) }
            }
            Button("Play history", systemImage: "clock") { show(.plays) }
            Button("Year in review", systemImage: "sparkles", action: review)
            Button("Manage crates", systemImage: "shippingbox") { show(.manageCrates) }
        } label: {
            HStack(spacing: 8) {
                Text(crate?.name ?? String(localized: "Library"))
                    .font(.title(size: 38))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                Image(systemName: "chevron.down")
                    .font(.system(size: 16, weight: .bold))
            }
            .foregroundStyle(colors.ink)
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .accessibilityLabel(crate?.name ?? String(localized: "Library"))
        .accessibilityHint("Chooses which crate to show")
        .accessibilityAddTraits(.isHeader)
    }

    private var modeSwitch: some View {
        HStack(spacing: 0) {
            ForEach(LibraryMode.allCases, id: \.self) { choice in
                pill(choice.name, isChosen: choice == mode, fillsWidth: true) { mode = choice }
            }
        }
        .background(colors.control, in: .capsule)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Library view")
    }

    private var wallControls: some View {
        HStack {
            ScrollViewReader { scroller in
                ScrollView(.horizontal) {
                    HStack(spacing: 4) {
                        ForEach(LibrarySort.allCases, id: \.self) { choice in
                            pill(choice.name, isChosen: choice == sort) { sort = choice }
                                .accessibilityLabel("Sort by \(choice.name)")
                                .id(choice)
                        }
                    }
                }
                .scrollIndicators(.hidden)
                .onAppear { scroller.scrollTo(sort) }
            }
            roundButton(
                "Covers across",
                systemImage: "square.grid.\(columns == 2 ? "2x2" : columns == 3 ? "3x3" : "4x3").fill"
            ) {
                columns = columns >= 4 ? 2 : columns + 1
            }
            .accessibilityValue("\(columns)")
        }
    }

    /// The order, except on the Wall, which has its own buttons for it, and what to leave out.
    private var filterMenu: some View {
        Menu {
            if mode != .wall {
                Picker("Sort by", selection: $sort) {
                    ForEach(LibrarySort.allCases, id: \.self) { Text($0.name).tag($0) }
                }
                .pickerStyle(.menu)
            }
            let choices = LibraryFilter.Choices(in: records)
            Section("Show only") {
                Picker("Genre", selection: $filter.genre) {
                    Text("Any genre").tag(String?.none)
                    ForEach(choices.genres, id: \.self) { Text($0).tag(Optional($0)) }
                }
                .disabled(choices.genres.isEmpty)
                Picker("Decade", selection: $filter.decade) {
                    Text("Any decade").tag(Int?.none)
                    ForEach(choices.decades, id: \.self) { Text(LibraryFilter.name(ofDecade: $0)).tag(Optional($0)) }
                }
                .disabled(choices.decades.isEmpty)
                Picker("Format", selection: $filter.format) {
                    Text("Any format").tag(String?.none)
                    ForEach(choices.formats, id: \.self) { Text($0).tag(Optional($0)) }
                }
                .disabled(choices.formats.isEmpty)
                Picker("Rating", selection: $filter.minimumRating) {
                    Text("Any rating").tag(Rating?.none)
                    ForEach(Rating.allCases.reversed(), id: \.self) {
                        Text(LibraryFilter.name(ofMinimum: $0)).tag(Optional($0))
                    }
                }
                .disabled(!choices.hasRatings && filter.minimumRating == nil)
                Toggle("Never played", isOn: $filter.neverPlayed)
            }
            .pickerStyle(.menu)
            if filter.hasChoices {
                Button("Clear filters", systemImage: "xmark") { filter.clearChoices() }
            }
        } label: {
            roundIcon("line.3.horizontal.decrease", isChosen: filter.hasChoices)
        }
        .accessibilityLabel(mode == .wall ? "Filter" : "Sort and filter")
        .accessibilityValue(filter.summary)
    }

    private var searchField: some View {
        HStack(spacing: 12) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 16, weight: .bold))
                    .accessibilityHidden(true)
                TextField(
                    "Search", text: $filter.search,
                    prompt: Text("Search \(crate?.name ?? String(localized: "your library"))")
                        .foregroundStyle(colors.ink.opacity(0.75))
                )
                .font(.text(size: 17))
                .focused($isTyping)
                .submitLabel(.search)
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
                if !filter.search.isEmpty {
                    Button {
                        filter.search = ""
                        isTyping = true
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .frame(width: 36, height: 44)
                            .contentShape(Rectangle())
                    }
                    .accessibilityLabel("Clear search")
                }
            }
            .padding(.leading, 14)
            .padding(.trailing, filter.search.isEmpty ? 14 : 4)
            .frame(minHeight: 44)
            .background(colors.control, in: .capsule)
            Button {
                filter.search = ""
                isSearching = false
            } label: {
                Text("Cancel")
                    .font(.text(size: 17, bold: true))
                    .fixedSize()
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
            }
        }
        .buttonStyle(.plain)
    }

    /// Says what's narrowing the library, so records don't seem to be missing.
    private var results: some View {
        HStack(spacing: 6) {
            Text("^[\(resultCount) record](inflect: true)")
                .font(.text(size: 16, bold: true))
                .fixedSize()
            Text(filter.summary)
                .font(.text(size: 16))
                .lineLimit(1)
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.updatesFrequently)
    }

    private func pill(
        _ title: String, isChosen: Bool, fillsWidth: Bool = false, action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            Text(title)
                .font(.text(size: 16, bold: true))
                .lineLimit(1)
                // The switch shares out the width, so its text may have to shrink.
                .minimumScaleFactor(fillsWidth ? 0.6 : 1)
                .fixedSize(horizontal: !fillsWidth, vertical: false)
                .padding(.horizontal, fillsWidth ? 6 : 13)
                .frame(maxWidth: fillsWidth ? .infinity : nil, minHeight: 44)
                .foregroundStyle(isChosen ? colors.chosenInk : colors.ink)
                .background(isChosen ? colors.chosen : .clear, in: .capsule)
                .contentShape(.capsule)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isChosen ? .isSelected : [])
    }

    private func roundButton(
        _ title: LocalizedStringKey, systemImage: String, action: @escaping () -> Void
    ) -> some View {
        Button(action: action) { roundIcon(systemImage) }
            .buttonStyle(.plain)
            .accessibilityLabel(title)
    }

    private func roundIcon(_ systemImage: String, isChosen: Bool = false) -> some View {
        Image(systemName: systemImage)
            .font(.system(size: 18, weight: .bold))
            .frame(width: 44, height: 44)
            .foregroundStyle(isChosen ? colors.chosenInk : colors.ink)
            .background(isChosen ? colors.chosen : colors.control, in: .circle)
            .contentShape(.circle)
    }
}
