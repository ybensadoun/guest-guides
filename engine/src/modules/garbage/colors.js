// The colours a bin may have (README.md, rule 18): one small palette, defined here once. A kind of rubbish may name one of
// them ("color": "brown"); the maker's editor offers the same swatches (onboarding-site/src/build.py pastes this file as
// RUB_COLORS), each with its name for screen readers. A bin is a shape drawn in its colour, on the page's background and
// on the Home tile's white circle: every colour here reads on both (3 to 1 or more against white, the yellow excepted, as
// the guide's packaging bin always was). No imports, so the maker and the node tests read it too.
export const BIN_COLORS = {
  brown: '#7A4A1E', yellow: '#F5C400', blue: '#1D4FA0', green: '#0E7C46',
  grey: '#6B6B6B', black: '#1F1F1F', red: '#D52B1E', orange: '#E0661A'
};
// Kinds the guide has always drawn in a colour of its own (engine/src/styles/app.css, --w-<id>, the same values as the
// palette's): a kind with no colour of its own keeps that one; any other kind with none is grey.
export const ID_COLORS = { organic: 'brown', packaging: 'yellow', paper: 'blue', rest: 'grey', sanitary: 'red', glass: 'green', kitchen: 'grey' };
// The name of a kind's colour in the palette: its own, else its id's, else grey (the editor's swatch that is pressed).
export const colorName = f => (f && BIN_COLORS[f.color] ? f.color : (f && ID_COLORS[f.id]) || 'grey');
// A kind's colour, as CSS: its own (one of BIN_COLORS), else its id's (the style's own variable), else grey.
export const colorOf = f => BIN_COLORS[f && f.color] || (f && ID_COLORS[f.id] ? `var(--w-${f.id})` : BIN_COLORS.grey);
