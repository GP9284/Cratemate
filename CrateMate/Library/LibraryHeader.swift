import SwiftUI

/// The title, the switch between views, and the controls for the current one.
struct LibraryHeader: View {
    let hasRecords: Bool
    @Binding var mode: LibraryMode
    @Binding var sort: LibrarySort
    @Binding var columns: Int
    let add: () -> Void

    private var colors: LibraryColors { mode.colors }

    var body: some View {
        VStack(spacing: 8) {
            HStack {
                Text("Library")
                    .font(.title(size: 38))
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                roundButton("Add a record", systemImage: "plus", action: add)
            }
            if hasRecords {
                modeSwitch
                if mode == .wall { wallControls }
            }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 10)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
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
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 4) {
                    ForEach(LibrarySort.allCases, id: \.self) { choice in
                        pill(choice.name, isChosen: choice == sort) { sort = choice }
                            .accessibilityLabel("Sort by \(choice.name)")
                    }
                }
                sortMenu
            }
            Spacer()
            roundButton(
                "Covers across",
                systemImage: "square.grid.\(columns == 2 ? "2x2" : columns == 3 ? "3x3" : "4x3").fill"
            ) {
                columns = columns >= 4 ? 2 : columns + 1
            }
            .accessibilityValue("\(columns)")
        }
    }

    /// Used when large text leaves no room for the buttons.
    private var sortMenu: some View {
        Menu {
            Picker("Sort by", selection: $sort) {
                ForEach(LibrarySort.allCases, id: \.self) { Text($0.name).tag($0) }
            }
        } label: {
            HStack(spacing: 6) {
                Text(sort.name)
                Image(systemName: "chevron.down").imageScale(.small)
            }
            .font(.text(size: 16, bold: true))
            .padding(.horizontal, 16)
            .frame(minHeight: 44)
            .foregroundStyle(colors.chosenInk)
            .background(colors.chosen, in: .capsule)
        }
        .accessibilityLabel("Sort by")
        .accessibilityValue(sort.name)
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
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: 18, weight: .bold))
                .frame(width: 44, height: 44)
                .background(colors.control, in: .circle)
                .contentShape(.circle)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
    }
}
