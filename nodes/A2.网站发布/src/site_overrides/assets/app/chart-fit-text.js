document.fonts.ready.then(() => ((spaceRows = false) => {
  const countLines = (text) => {
    const range = document.createRange();
    range.selectNodeContents(text);
    return new Set([...range.getClientRects()].filter(rect => rect.width > 0).map(rect => Math.round(rect.top))).size;
  };
  const cells = [...document.querySelectorAll('.two-lines')];
  const failures = [];
  for (const text of cells) {
    const cell = text.parentElement;
    if (cell.classList.contains('cab')) {
      if (countLines(text) > 2) failures.push([cell.closest('section').querySelector('h2').textContent, cell.textContent]);
      continue;
    }
    cell.style.removeProperty('font-size');
    let font = Number.parseFloat(getComputedStyle(cell).fontSize);
    const lineLimit = 2;
    if (!cell.classList.contains('type') && countLines(text) > 1) {
      font = Math.min(font, 12.25);
      cell.style.fontSize = `${font}px`;
    }
    while (countLines(text) > lineLimit && font > 10.5) {
      font = Math.max(10.5, font - 0.25);
      cell.style.fontSize = `${font}px`;
    }
    if (countLines(text) > lineLimit) failures.push([cell.closest('section').querySelector('h2').textContent, cell.textContent]);
  }
  if (spaceRows) {
    const main = document.querySelector('main');
    const bottom = main.getBoundingClientRect().bottom - parseFloat(getComputedStyle(main).paddingBottom);
    const rowsByColumn = [...main.querySelectorAll('article')].map(column =>
      [column, [...column.querySelectorAll('tbody tr:not(.model-heading)')]]);
    for (const [, rows] of rowsByColumn) {
      for (const row of rows) row.style.removeProperty('--row-height');
    }
    for (const [column, rows] of rowsByColumn) {
      const spare = bottom - column.getBoundingClientRect().bottom - 1;
      if (spare <= 0 || !rows.length) continue;
      const measurements = rows.map(row => ({
        row, height: row.getBoundingClientRect().height,
        weight: [...row.querySelectorAll('.two-lines')].some(text => countLines(text) > 1) ? 2 : 1
      }));
      const unit = Math.min(2, spare / measurements.reduce((sum, item) => sum + item.weight, 0));
      for (const {row, height, weight} of measurements) {
        const target = Math.floor((height + unit * weight) * 4) / 4;
        if (target > height) row.style.setProperty('--row-height', `${target}px`);
      }
    }
  }
  return failures;
})(true));
