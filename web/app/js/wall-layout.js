// Which covers are in which row of the Wall.

/** With three across, the newest record is shown large, with the next two beside it. */
export function wallLayout(count, columns, isNewestFirst) {
  const hasLargeCover = isNewestFirst && columns === 3 && count >= 3;
  return {
    hasLargeCover,
    rowOf(index) {
      if (!hasLargeCover) return Math.floor(index / columns);
      return index < 3 ? Math.floor(index / 2) : 2 + Math.floor((index - 3) / 3);
    },
    firstIn(row) {
      const index = hasLargeCover ? (row < 2 ? 0 : 3 + (row - 2) * 3) : row * columns;
      return Math.min(Math.max(index, 0), Math.max(count - 1, 0));
    },
  };
}

/** The first and last rows in sight. A row that's only just cut off still counts. */
export function visibleRows(offset, height, side) {
  if (side <= 0) return [0, 0];
  const first = Math.max(0, Math.ceil(offset / side - 0.1));
  return [first, Math.max(first, Math.floor((offset + height) / side + 0.1) - 1)];
}
