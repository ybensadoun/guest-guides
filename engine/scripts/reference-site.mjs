// The sample guide of the tests and the build's default site: one folder of sites/, named here and nowhere else in the
// tests and the build scripts (5 Dec 2026). Every module's README compares its look to this guide. The day the folder
// moves or gets another name, this line is the one to change; nothing here reads a live guide or the database.
export const REF = 'ca-la-kimberly';
export const refUrl = (file = '') => new URL(`../../sites/${REF}/${file}`, import.meta.url);
