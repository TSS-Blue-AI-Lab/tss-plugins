// 18px line icons, copied from the approved design.
// Path data only: the SVG element is built with createElementNS in dom.js so no markup string
// is ever assigned into the DOM.
export const ICONS = {
  previous: { viewBox: '0 0 24 24', shapes: [{ tag: 'path', attrs: { d: 'm15 5-7 7 7 7' } }] },
  open: { viewBox: '0 0 24 24', shapes: [{ tag: 'path', attrs: { d: 'm6 9 6 6 6-6' } }] },
  next: { viewBox: '0 0 24 24', shapes: [{ tag: 'path', attrs: { d: 'm9 5 7 7-7 7' } }] },
  board: { viewBox: '0 0 24 24', shapes: [
    { tag: 'rect', attrs: { x: '3', y: '3', width: '18', height: '18', rx: '2' } },
    { tag: 'path', attrs: { d: 'M9 3v18M15 3v18' } },
  ] },
  runs: { viewBox: '0 0 24 24', shapes: [
    { tag: 'path', attrs: { d: 'M3 11a9 9 0 1 1 2.7 7.1M3 4v7h7M12 7v5l3 2' } },
  ] },
  falsepositives: { viewBox: '0 0 24 24', shapes: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '9' } },
    { tag: 'path', attrs: { d: 'm6 6 12 12' } },
  ] },
  hunters: { viewBox: '0 0 24 24', shapes: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '8' } },
    { tag: 'path', attrs: { d: 'M12 2v5M12 17v5M2 12h5M17 12h5' } },
  ] },
}
