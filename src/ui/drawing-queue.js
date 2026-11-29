export function drawingQueueView() {
  const panel = document.getElementById('drawing-queue');
  const list = panel.querySelector('ol');
  return {
    render(names) {
      // Append each spoken request, including duplicates, and reuse stable rows.
      while (list.children.length > names.length) list.firstElementChild.remove();
      names.forEach((name, i) => {
        let row = list.children[i];
        if (!row) {
          row = document.createElement('li');
          const label = document.createElement('span');
          label.dataset.role = 'queue-name';
          row.append(label);
          list.append(row);
        }
        if (row.firstChild.textContent !== name) row.firstChild.textContent = name;
      });
      panel.hidden = names.length === 0;
    },
  };
}
