#!/usr/bin/env node
// The sample guide in the phone of the maker's first page (hellohouse.guide/, Yohann, 2 Dec 2026: "very generic things [...]
// even if you opened it from Italy, you would see something that makes sense to you"; "Make it super generic"): a made-up
// house, "The Garden House", with no town, region, country, street or business in it, only what is true of a holiday home
// anywhere (the welcome card, the Wi-Fi, rubbish, the house guide, 112). Nothing around the house: places need a real pin.
//   node engine/scripts/sample-guide.mjs        writes sites/_viewer/public/sample/guide.json
// Made like a real guide: the real generator (engine/scripts/generate-site.py) from made-up answers, the five other languages
// from TR below, the content check, then guide-to-row (the worker's own conversion) into the content a database row holds.
// sites/sample-garden-house/ and the temporary folder are always removed. Nothing paid, nothing on the network: the point is
// the open sea (no country, so nothing is cut; no station, no stop, no taxi), and its position is taken out of the file.
// The shared viewer opens it at /sample?embed, from /g-app/sample/ (engine/src/viewer.js); build-viewer copies this folder
// there (sites/_viewer/public is the viewer's public folder). The cover, cover.svg beside it, is drawn by hand.
// After a change here or in the engine: run this, then engine/scripts/sample-guide.test.mjs, then npm run build-viewer.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SLUG = 'sample-garden-house', OUT = join(ROOT, 'sites/_viewer/public/sample/guide.json');
export const ASSET_BASE = '/g-app/sample/';

// The house's name in the guide's six languages (the maker's phone shows the guide in the maker's language).
export const NAME = { en: 'The Garden House', es: 'La Casa del Jardín', fr: 'La Maison du Jardin', ca: 'La Casa del Jardí', de: 'Das Gartenhaus', nl: 'Het Tuinhuis' };

const ANSWERS = {
  languages: ['en', 'es', 'fr', 'ca', 'de', 'nl'], sourceLang: 'en',
  guideName: NAME.en, placeName: NAME.en,
  checkIn: '16:00', checkOut: '11:00', coverChoice: 'drawn', world: 'country',
  tagline: 'Make yourself at home.',
  wifiName: 'GardenHouse-Guests', wifiPassword: 'sample-password-123',
  rubbishMode: 'Bins at the house',
  rubbishPlan: { organic: ['mon', 'wed', 'fri', 'sun'], packaging: ['tue', 'sat'], paper: ['thu'], rest: ['tue', 'fri'] },
  rubbishTime: '07:00', rubbishNotes: 'Rinse bottles and jars before they go in the bin.',
  arrival: 'Check-in from 16:00. The key is in the key box by the front door.\nThe code of the key box is in your booking messages.',
  howTos: [
    'The heating is set on the thermostat in the hall. Please turn it down when you go out.',
    'Spare keys are in the small box in the kitchen drawer.',
    'The coffee machine takes ground coffee. Filters are in the cupboard above it.',
    'Hot water takes a minute to reach the shower.',
    'Extra blankets and pillows are in the bedroom wardrobe.',
    'The garden lights switch on by the back door.',
    'The washing machine is under the stairs. Detergent is on the shelf above.',
  ].join('\n'),
  houseRules: 'Quiet hours are from 22:00 to 08:00.\nPlease do not smoke inside.\nNo parties or events.',
  checkoutTasks: 'Put used towels in the bath.\nStart the dishwasher.\nLeave the key in the key box.',
  sleeping: 'Bedroom 1: one double bed.\nBedroom 2: two single beds.',
  propertyType: 'Entire home', sleeps: '4', bedrooms: '2', beds: '3', bathrooms: '1',
  amenities: ['wifi', 'kitchen', 'washer', 'heating', 'hair_dryer', 'essentials', 'coffee_maker', 'dishwasher', 'garden_view'],
  rooms: [
    { n: 'Living room', c: 'Living room', t: 'The sofa turns into a bed. Sheets are in the chest beside it.' },
    { n: 'Kitchen', c: 'Kitchen', t: 'Please run the dishwasher before you leave.' },
    { n: 'Bedroom 1', c: 'Bedroom', t: 'The blinds close with the switch by the door.' },
    { n: 'Bedroom 2', c: 'Bedroom', t: 'A travel cot is in the wardrobe.' },
    { n: 'Bathroom', c: 'Bathroom', t: 'Towels are on the shelf. More are in the hall cupboard.' },
    { n: 'Garden', c: 'Garden', t: 'Please close the gate at night.' },
  ],
  modules: { houseguide: true, emergency: true, rubbish: true, wifi: true, house: true, markets: false, events: false, eat: false, todo: false, nightlife: false, map: false, quick: false },
};

// Every English text of the answers in the five other languages (the generator's own lines it says itself).
export const TR = {
  'Make yourself at home.': { es: 'Estás en tu casa.', fr: 'Faites comme chez vous.', ca: 'Fes com si fossis a casa.', de: 'Fühl dich wie zu Hause.', nl: 'Voel je thuis.' },
  'Rinse bottles and jars before they go in the bin.': { es: 'Enjuaga botellas y tarros antes de tirarlos al cubo.', fr: 'Rincez bouteilles et bocaux avant de les mettre à la poubelle.', ca: 'Esbandeix ampolles i pots abans de llençar-los al cubell.', de: 'Spül Flaschen und Gläser aus, bevor sie in die Tonne kommen.', nl: 'Spoel flessen en potten om voor ze in de bak gaan.' },
  'Check-in from 16:00. The key is in the key box by the front door.': { es: 'Entrada a partir de las 16:00. La llave está en la caja junto a la puerta principal.', fr: 'Arrivée à partir de 16:00. La clé est dans la boîte à clés près de la porte d’entrée.', ca: 'Entrada a partir de les 16:00. La clau és a la caixa de claus al costat de la porta principal.', de: 'Check-in ab 16:00. Der Schlüssel ist im Schlüsselkasten an der Haustür.', nl: 'Inchecken vanaf 16:00. De sleutel zit in het sleutelkastje bij de voordeur.' },
  'The code of the key box is in your booking messages.': { es: 'El código de la caja está en los mensajes de tu reserva.', fr: 'Le code de la boîte à clés est dans les messages de votre réservation.', ca: 'El codi de la caixa és als missatges de la teva reserva.', de: 'Den Code des Schlüsselkastens findest du in den Nachrichten zu deiner Buchung.', nl: 'De code van het sleutelkastje staat in de berichten van je boeking.' },
  'The heating is set on the thermostat in the hall. Please turn it down when you go out.': { es: 'La calefacción se regula en el termostato del pasillo. Bájala cuando salgas.', fr: 'Le chauffage se règle sur le thermostat de l’entrée. Baissez-le quand vous sortez.', ca: 'La calefacció es regula al termòstat del passadís. Abaixa-la quan surtis.', de: 'Die Heizung stellst du am Thermostat im Flur ein. Bitte dreh sie herunter, wenn du rausgehst.', nl: 'De verwarming stel je in op de thermostaat in de gang. Zet hem lager als je weggaat.' },
  'Spare keys are in the small box in the kitchen drawer.': { es: 'Las llaves de repuesto están en la cajita del cajón de la cocina.', fr: 'Les clés de secours sont dans la petite boîte du tiroir de la cuisine.', ca: 'Les claus de recanvi són a la capseta del calaix de la cuina.', de: 'Ersatzschlüssel liegen in der kleinen Box in der Küchenschublade.', nl: 'Reservesleutels liggen in het doosje in de keukenla.' },
  'The coffee machine takes ground coffee. Filters are in the cupboard above it.': { es: 'La cafetera usa café molido. Los filtros están en el armario de encima.', fr: 'La cafetière prend du café moulu. Les filtres sont dans le placard au-dessus.', ca: 'La cafetera fa servir cafè mòlt. Els filtres són a l’armari de sobre.', de: 'Die Kaffeemaschine nimmt gemahlenen Kaffee. Filter sind im Schrank darüber.', nl: 'Het koffiezetapparaat werkt met gemalen koffie. Filters liggen in het kastje erboven.' },
  'Hot water takes a minute to reach the shower.': { es: 'El agua caliente tarda un minuto en llegar a la ducha.', fr: 'L’eau chaude met une minute à arriver à la douche.', ca: 'L’aigua calenta triga un minut a arribar a la dutxa.', de: 'Warmes Wasser braucht eine Minute bis zur Dusche.', nl: 'Warm water heeft een minuut nodig om bij de douche te komen.' },
  'Extra blankets and pillows are in the bedroom wardrobe.': { es: 'Hay mantas y almohadas de más en el armario del dormitorio.', fr: 'Des couvertures et oreillers en plus sont dans l’armoire de la chambre.', ca: 'Hi ha mantes i coixins de més a l’armari de l’habitació.', de: 'Extra Decken und Kissen sind im Kleiderschrank im Schlafzimmer.', nl: 'Extra dekens en kussens liggen in de kledingkast van de slaapkamer.' },
  'The garden lights switch on by the back door.': { es: 'Las luces del jardín se encienden junto a la puerta trasera.', fr: 'Les lumières du jardin s’allument près de la porte de derrière.', ca: 'Els llums del jardí s’encenen al costat de la porta del darrere.', de: 'Das Gartenlicht schaltest du an der Hintertür ein.', nl: 'De tuinverlichting gaat aan bij de achterdeur.' },
  'The washing machine is under the stairs. Detergent is on the shelf above.': { es: 'La lavadora está debajo de la escalera. El detergente, en el estante de encima.', fr: 'Le lave-linge est sous l’escalier. La lessive est sur l’étagère au-dessus.', ca: 'La rentadora és sota l’escala. El detergent, al prestatge de sobre.', de: 'Die Waschmaschine steht unter der Treppe. Waschmittel ist im Regal darüber.', nl: 'De wasmachine staat onder de trap. Wasmiddel staat op de plank erboven.' },
  'Quiet hours are from 22:00 to 08:00.': { es: 'Horas de silencio: de 22:00 a 08:00.', fr: 'Calme de 22:00 à 08:00.', ca: 'Hores de silenci: de 22:00 a 08:00.', de: 'Ruhezeit ist von 22:00 bis 08:00.', nl: 'Stilte tussen 22:00 en 08:00.' },
  'Please do not smoke inside.': { es: 'Por favor, no fumes dentro.', fr: 'Merci de ne pas fumer à l’intérieur.', ca: 'Si us plau, no fumis a dins.', de: 'Bitte rauche nicht im Haus.', nl: 'Rook alsjeblieft niet binnen.' },
  'No parties or events.': { es: 'No se permiten fiestas ni eventos.', fr: 'Pas de fêtes ni d’événements.', ca: 'No es permeten festes ni esdeveniments.', de: 'Keine Partys oder Veranstaltungen.', nl: 'Geen feesten of evenementen.' },
  'Put used towels in the bath.': { es: 'Deja las toallas usadas en la bañera.', fr: 'Mettez les serviettes utilisées dans la baignoire.', ca: 'Deixa les tovalloles usades a la banyera.', de: 'Leg benutzte Handtücher in die Badewanne.', nl: 'Leg gebruikte handdoeken in het bad.' },
  'Start the dishwasher.': { es: 'Pon el lavavajillas en marcha.', fr: 'Lancez le lave-vaisselle.', ca: 'Engega el rentaplats.', de: 'Schalte die Spülmaschine ein.', nl: 'Zet de vaatwasser aan.' },
  'Leave the key in the key box.': { es: 'Deja la llave en la caja de llaves.', fr: 'Laissez la clé dans la boîte à clés.', ca: 'Deixa la clau a la caixa de claus.', de: 'Leg den Schlüssel in den Schlüsselkasten.', nl: 'Leg de sleutel in het sleutelkastje.' },
  'Bedroom 1: one double bed.': { es: 'Dormitorio 1: una cama doble.', fr: 'Chambre 1 : un lit double.', ca: 'Habitació 1: un llit doble.', de: 'Schlafzimmer 1: ein Doppelbett.', nl: 'Slaapkamer 1: een tweepersoonsbed.' },
  'Bedroom 2: two single beds.': { es: 'Dormitorio 2: dos camas individuales.', fr: 'Chambre 2 : deux lits simples.', ca: 'Habitació 2: dos llits individuals.', de: 'Schlafzimmer 2: zwei Einzelbetten.', nl: 'Slaapkamer 2: twee eenpersoonsbedden.' },
  'The sofa turns into a bed. Sheets are in the chest beside it.': { es: 'El sofá se convierte en cama. Las sábanas están en el baúl de al lado.', fr: 'Le canapé se transforme en lit. Les draps sont dans le coffre à côté.', ca: 'El sofà es converteix en llit. Els llençols són al bagul del costat.', de: 'Das Sofa lässt sich zum Bett ausziehen. Bettwäsche ist in der Truhe daneben.', nl: 'De bank wordt een bed. Lakens liggen in de kist ernaast.' },
  'Please run the dishwasher before you leave.': { es: 'Pon el lavavajillas antes de irte.', fr: 'Lancez le lave-vaisselle avant de partir.', ca: 'Engega el rentaplats abans de marxar.', de: 'Bitte schalte vor der Abreise die Spülmaschine ein.', nl: 'Zet de vaatwasser aan voor je vertrekt.' },
  'The blinds close with the switch by the door.': { es: 'Las persianas se cierran con el interruptor junto a la puerta.', fr: 'Les volets se ferment avec l’interrupteur près de la porte.', ca: 'Les persianes es tanquen amb l’interruptor del costat de la porta.', de: 'Die Rollläden schließt du mit dem Schalter an der Tür.', nl: 'De rolluiken gaan dicht met de schakelaar bij de deur.' },
  'A travel cot is in the wardrobe.': { es: 'Hay una cuna de viaje en el armario.', fr: 'Un lit parapluie est dans l’armoire.', ca: 'Hi ha un bressol de viatge a l’armari.', de: 'Ein Reisebett steht im Kleiderschrank.', nl: 'Er staat een reisbedje in de kledingkast.' },
  'Towels are on the shelf. More are in the hall cupboard.': { es: 'Las toallas están en el estante. Hay más en el armario del pasillo.', fr: 'Les serviettes sont sur l’étagère. Il y en a d’autres dans le placard de l’entrée.', ca: 'Les tovalloles són al prestatge. N’hi ha més a l’armari del passadís.', de: 'Handtücher liegen im Regal. Weitere sind im Flurschrank.', nl: 'Handdoeken liggen op de plank. Meer liggen in de gangkast.' },
  'Please close the gate at night.': { es: 'Por favor, cierra la verja por la noche.', fr: 'Merci de fermer le portail la nuit.', ca: 'Si us plau, tanca la tanca a la nit.', de: 'Bitte schließ nachts das Gartentor.', nl: 'Doe ’s nachts alsjeblieft het hek dicht.' },
};

// Emergencies' Health group (finish, below), in the six languages.
const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const HEALTH = [
  { id: 'pharmacy', schedule: [{ days: WEEK, open: '09:00', close: '20:00' }],
    name: { en: 'Pharmacy', es: 'Farmacia', fr: 'Pharmacie', ca: 'Farmàcia', de: 'Apotheke', nl: 'Apotheek' },
    what: { en: 'The nearest one is five minutes away by car. On Sundays, the pharmacy on duty is listed on its door.', es: 'La más cercana está a cinco minutos en coche. Los domingos, la farmacia de guardia figura en su puerta.', fr: 'La plus proche est à cinq minutes en voiture. Le dimanche, la pharmacie de garde est affichée sur sa porte.', ca: 'La més propera és a cinc minuts en cotxe. Els diumenges, la farmàcia de guàrdia surt a la seva porta.', de: 'Die nächste ist fünf Minuten mit dem Auto entfernt. Sonntags hängt die Notdienst-Apotheke an ihrer Tür aus.', nl: 'De dichtstbijzijnde is vijf minuten met de auto. Op zondag staat de dienstapotheek op de deur.' } },
  { id: 'doctor', schedule: [{ days: WEEK.slice(0, 5), open: '08:00', close: '18:00' }],
    name: { en: 'Doctor', es: 'Médico', fr: 'Médecin', ca: 'Metge', de: 'Arztpraxis', nl: 'Huisarts' },
    what: { en: 'For anything that is not urgent. Ten minutes away by car.', es: 'Para todo lo que no sea urgente. A diez minutos en coche.', fr: 'Pour tout ce qui n’est pas urgent. À dix minutes en voiture.', ca: 'Per a tot el que no sigui urgent. A deu minuts en cotxe.', de: 'Für alles, was nicht dringend ist. Zehn Minuten mit dem Auto.', nl: 'Voor alles wat niet dringend is. Tien minuten met de auto.' } },
];

const run = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 3).join(' ')} failed (${r.status}):\n${(r.stderr || '') + (r.stdout || '')}`.slice(0, 4000));
  return r;
};
const put = (file, data) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(data, null, 1)); };

// The row's content, made ready for the first page: the house's position out (no map, no place), the name in each language,
// the cover drawn for it, the files at /g-app/sample/.
export function finish(row) {
  const c = row.content;
  c.site.slug = 'sample'; c.site.storageKey = 'sample-garden-house'; c.assetBase = ASSET_BASE; c.favicon = false;
  c.site.description = 'A sample guest guide.';
  delete c.site.shareImage; delete c.site.previewImages;
  const h = c.files.house;
  delete h.lat; delete h.lng; delete h.country; delete h.listing;
  h.photo = 'cover.svg'; h.cover = 'photo'; h.photoPos = '50% 50%';
  for (const [l, o] of Object.entries(c.i18n)) { o.appName = NAME[l]; o.houseName = NAME[l]; o.brandSub = ''; }
  c.site.name = NAME.en; c.site.names = NAME;   // the viewer shows the name in the language the frame asks for (?lang)
  // Emergencies: 112 (the generator's minimum), then a pharmacy and a doctor said in general words, with no name and no
  // number, so that the page reads as a real one does without pointing at any country's services.
  const health = c.files.emergency.groups.find(g => g.id === 'health');
  health.items = HEALTH;
  return row;
}

function make() {
  const dir = join(ROOT, 'sites', SLUG);
  if (existsSync(dir)) throw new Error(`sites/${SLUG} exists already: remove it first (this script removes the folder it makes)`);
  const tmp = mkdtempSync(join(tmpdir(), 'sample-guide-'));
  try {
    const sub = join(tmp, 'sub'), noStops = join(tmp, 'nostops'), trf = join(tmp, 'translations.json');
    mkdirSync(noStops, { recursive: true });
    put(join(sub, 'host.json'), { answers: ANSWERS });
    put(join(sub, 'geocode.json'), {});
    put(trf, TR);
    // The open sea, far from any coast: no country, no station, no stop (STOPS_DIR empty, no STOPS_BASE).
    const env = { STOPS_DIR: noStops, STOPS_BASE: '' };
    run('python3', ['engine/scripts/generate-site.py', sub, '--slug', SLUG, '--lat', '-30', '--lng', '-20', '--src', 'en', '--translations', trf], env);
    const left = JSON.parse(readFileSync(join(dir, 'docs/untranslated.json'), 'utf8'));
    if (left.length) throw new Error(`${left.length} texts are not in TR: ${JSON.stringify(left)}`);
    const checked = run('node', ['engine/scripts/run.js', 'check', SLUG]);
    console.log(checked.stdout.trim().split('\n').pop());
    const row = finish(JSON.parse(run('node', ['engine/scripts/guide-to-row.mjs', SLUG, '']).stdout));
    const out = { _doc: 'The sample guide in the phone of the maker\'s first page, made by engine/scripts/sample-guide.mjs (never by hand): a made-up house with no town, country or business in it. content and theme as a guide\'s database row holds them; the Wi-Fi is made up.', ...row };
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
    console.log('made: ' + OUT.slice(ROOT.length + 1));
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { make(); } catch (e) { console.error(String(e.message || e)); process.exitCode = 1; }
}
