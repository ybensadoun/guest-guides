#!/usr/bin/env node
// The sample guide in the phone of the maker's first page (hellohouse.guide/): "The Garden House", a made-up house with Ca La
// Kimberly's look, cover and photos and places named in general words (Yohann, 2 Dec 2026: "use the Kimberly color scheme
// [...] you can use the Kimberly photos and everything. It's just that the locations should be generic"; before, the same
// day: "Make it super generic"). No town, region, country, street, business, position, host, review or listing link in it.
//   node engine/scripts/sample-guide.mjs          writes sites/_viewer/public/sample/ (guide.json and the pictures it shows)
//   node engine/scripts/sample-guide.mjs --keep   the same, and keeps sites/sample-garden-house/ for the checks (frame-check,
//                                                  ux-check, contrast-check); remove it after, it is never committed
// Made like a real guide: the real generator (engine/scripts/generate-site.py) from made-up answers and uploads (Ca La
// Kimberly's cover, logo and some room photos, from sites/ca-la-kimberly/public, under the generator's own neutral names),
// the five other languages from TR below; then the places around the house in general words (AROUND: Local markets, Eat and
// drink, Things to do, each with its one-line reason, in six languages, no position: the engine shows a place with no
// position with no distance, no map and no button that leads nowhere, places/README.md rule 31), the content check, and
// guide-to-row (the worker's own conversion) into the content a database row holds. Nothing paid, nothing on the network:
// the point is the open sea (no country, so nothing is cut; no station, no stop, no taxi), and every position is taken out.
// The shared viewer opens it at /sample?embed, from /g-app/sample/ (engine/src/viewer.js); build-viewer copies this folder
// there (sites/_viewer/public is the viewer's public folder).
// After a change here or in the engine: run this, then engine/scripts/sample-guide.test.mjs, then npm run build-viewer.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, copyFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { REF } from './reference-site.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SLUG = 'sample-garden-house', DIR_OUT = join(ROOT, 'sites/_viewer/public/sample'), OUT = join(DIR_OUT, 'guide.json');
const CLK = join(ROOT, 'sites', REF, 'public');
export const ASSET_BASE = '/g-app/sample/';

// The house's name in the guide's six languages (the maker's phone shows the guide in the maker's language).
export const NAME = { en: 'The Garden House', es: 'La Casa del Jardín', fr: 'La Maison du Jardin', ca: 'La Casa del Jardí', de: 'Das Gartenhaus', nl: 'Het Tuinhuis' };

const ANSWERS = {
  languages: ['en', 'es', 'fr', 'ca', 'de', 'nl'], sourceLang: 'en',
  guideName: NAME.en, placeName: NAME.en,
  checkIn: '16:00', checkOut: '11:00', world: 'bauhaus',   // Ca La Kimberly's look: its world, Bauhaus summer (worlds.js)
  tagline: 'Make yourself at home.',
  welcome: 'A bright house with a garden and a pool. Cook outside on the patio, then rest in the shade.',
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
  propertyType: 'House', sleeps: '4', bedrooms: '2', bathrooms: '1',   // no count of beds: the facts line keeps to two lines at 360 px in German
  amenities: ['wifi', 'kitchen', 'washer', 'heating', 'hair_dryer', 'essentials', 'coffee_maker', 'dishwasher', 'garden_view', 'pool', 'garden', 'patio', 'bbq'],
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

// The pictures, Ca La Kimberly's own (sites/ca-la-kimberly/public), given to the generator as a host's uploads: the cover
// (the drawn picture its guide shows, kept at its crop, photoPos in finish), the logo (a dog, no letter and no name) and
// one to three photos a room, in the rooms' order. The generator names them as it names any host's (house.jpg,
// logo-head.png, guide/<kind of room>-<n>.jpg): nothing in a file name says where they come from. No photo of the front of
// the house or of its street.
const UPLOADS = [
  { kind: 'cover', file: 'house.jpg' }, { kind: 'logo', file: 'logo-head.png' },
  ...[['living-1', 'Living room'], ['kitchen-2', 'Kitchen'], ['bed1-1', 'Bedroom 1'], ['bed2-1', 'Bedroom 2'], ['bath1-2', 'Bathroom'],
    ['garden-3', 'Garden'], ['pool-1', 'Garden'], ['patio-1', 'Garden']].map(([f, room]) => ({ kind: 'photo', file: `guide/${f}.jpg`, room: room.replace(/ \d$/, ''), label: room })),
];

// Around the house, in general words (Yohann, 2 Dec 2026: "the locations should be generic"): names true anywhere and typical
// of no country, no sea and no mountain, each with its one-line reason (docs/CURATION.md), its kind (engine/src/kinds.json:
// the type said in six languages comes from there) and its hours. No position, no town, no Google id, no link (nomap: the
// engine shows no distance, no map and no Directions for such a place, places/README.md rule 31). Markets every day
// but Thursday, so What's on at the end of Home has one today on six days of seven, and in the next two days always.
// No Local events: an event has its dates, and a file that is never rebuilt would soon list past ones.
const L6 = (en, es, fr, ca, de, nl) => ({ en, es, fr, ca, de, nl });
const ALL = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], TUE_SUN = ALL.slice(1);
export const AROUND = {
  markets: [
    { id: 'morning', category: 'street', schedule: [{ days: ['mon', 'wed', 'fri'], open: '08:00', close: '13:00' }], tags: ['fruitveg'],
      name: L6('The morning market', 'El mercado de la mañana', 'Le marché du matin', 'El mercat del matí', 'Der Morgenmarkt', 'De ochtendmarkt'),
      description: L6('Fruit and veg from the farms around, three mornings a week.', 'Fruta y verdura de las granjas de alrededor, tres mañanas por semana.', 'Fruits et légumes des fermes alentour, trois matins par semaine.', 'Fruita i verdura de les granges del voltant, tres matins per setmana.', 'Obst und Gemüse von den Höfen ringsum, an drei Morgen pro Woche.', 'Groente en fruit van de boerderijen in de buurt, drie ochtenden per week.') },
    { id: 'tuesday', category: 'street', schedule: [{ days: ['tue'], open: '08:00', close: '13:00' }], tags: ['cheese', 'food'],
      name: L6('Tuesday market', 'Mercadillo del martes', 'Marché du mardi', 'Mercat del dimarts', 'Dienstagsmarkt', 'Dinsdagmarkt'),
      description: L6('Cheese, bread and honey from local makers.', 'Queso, pan y miel de productores locales.', 'Fromage, pain et miel de producteurs locaux.', 'Formatge, pa i mel de productors locals.', 'Käse, Brot und Honig aus der Gegend.', 'Kaas, brood en honing uit de streek.') },
    { id: 'weekend', category: 'street', schedule: [{ days: ['sat', 'sun'], open: '09:00', close: '14:00' }], tags: ['food', 'clothes', 'plants'],
      name: L6('Weekend market', 'Mercadillo del fin de semana', 'Marché du week-end', 'Mercat del cap de setmana', 'Wochenendmarkt', 'Weekendmarkt'),
      description: L6('The big one: food, clothes and plants. Go early.', 'El grande: comida, ropa y plantas. Ve temprano.', 'Le grand : produits frais, vêtements et plantes. Allez-y tôt.', 'El gran: menjar, roba i plantes. Ves-hi d’hora.', 'Der große: Essen, Kleidung und Pflanzen. Komm früh.', 'De grote: eten, kleding en planten. Ga vroeg.') },
  ],
  restaurants: [
    { id: 'bakery', icon: 'croissant', tags: ['dogs'], schedule: [{ days: TUE_SUN, open: '07:30', close: '14:00' }],
      name: L6('The bakery on the square', 'La panadería de la plaza', 'La boulangerie de la place', 'El forn de la plaça', 'Die Bäckerei am Platz', 'De bakker aan het plein'),
      description: L6('Fresh bread by eight. Go early on Sundays.', 'Pan recién hecho a las ocho. Ve temprano el domingo.', 'Du pain frais dès huit heures. Allez-y tôt le dimanche.', 'Pa acabat de fer a les vuit. Ves-hi d’hora el diumenge.', 'Frisches Brot ab acht. Geh sonntags früh hin.', 'Vers brood vanaf acht uur. Ga op zondag vroeg.') },
    { id: 'cafe', icon: 'mug', tags: ['dogs'], schedule: [{ days: ALL, open: '08:00', close: '20:00' }],
      name: L6('The café with the shady terrace', 'El café de la terraza a la sombra', 'Le café à la terrasse ombragée', 'El cafè de la terrassa a l’ombra', 'Das Café mit der schattigen Terrasse', 'Het café met het schaduwrijke terras'),
      description: L6('Good coffee and a quiet table in the shade.', 'Buen café y una mesa tranquila a la sombra.', 'Un bon café et une table au calme, à l’ombre.', 'Bon cafè i una taula tranquil·la a l’ombra.', 'Guter Kaffee und ein ruhiger Tisch im Schatten.', 'Goede koffie en een rustig tafeltje in de schaduw.') },
    { id: 'family', icon: 'pot', tags: ['veggie'], schedule: [{ days: TUE_SUN, open: '13:00', close: '16:00' }, { days: TUE_SUN, open: '20:00', close: '23:00' }],
      name: L6('The family restaurant', 'El restaurante familiar', 'Le restaurant familial', 'El restaurant familiar', 'Das Familienrestaurant', 'Het familierestaurant'),
      description: L6('Ask for the dish of the day. Book at weekends.', 'Pide el plato del día. Reserva el fin de semana.', 'Demandez le plat du jour. Réservez le week-end.', 'Demana el plat del dia. Reserva el cap de setmana.', 'Frag nach dem Tagesgericht. Am Wochenende reservieren.', 'Vraag naar de dagschotel. Reserveer in het weekend.') },
    { id: 'pizzeria', icon: 'pizza', tags: [], schedule: [{ days: TUE_SUN, open: '19:00', close: '23:00' }],
      name: L6('The pizzeria', 'La pizzería', 'La pizzeria', 'La pizzeria', 'Die Pizzeria', 'De pizzeria'),
      description: L6('Take a pizza home and eat it in the garden.', 'Llévate una pizza y cómetela en el jardín.', 'Emportez une pizza et mangez-la au jardin.', 'Emporta’t una pizza i menja-la al jardí.', 'Nimm eine Pizza mit und iss sie im Garten.', 'Neem een pizza mee en eet hem in de tuin.') },
  ],
  todo: [
    { id: 'playground', icon: 'trampoline', tags: ['kidsfun'], schedule: [{ days: ALL, open: '09:00', close: '21:00' }],
      name: L6('The big playground', 'El parque infantil grande', 'La grande aire de jeux', 'El parc infantil gran', 'Der große Spielplatz', 'De grote speeltuin'),
      description: L6('Swings, slides and benches in the shade for the grown-ups.', 'Columpios, toboganes y bancos a la sombra para los mayores.', 'Balançoires, toboggans et bancs à l’ombre pour les grands.', 'Gronxadors, tobogans i bancs a l’ombra per als grans.', 'Schaukeln, Rutschen und Bänke im Schatten für die Großen.', 'Schommels, glijbanen en bankjes in de schaduw voor de ouders.') },
    { id: 'museum', icon: 'palette', tags: [], schedule: [{ days: TUE_SUN, open: '10:00', close: '14:00' }],
      name: L6('The little local museum', 'El pequeño museo local', 'Le petit musée local', 'El petit museu local', 'Das kleine Heimatmuseum', 'Het kleine streekmuseum'),
      description: L6('An hour of local history. Free on Sundays.', 'Una hora de historia local. Gratis los domingos.', 'Une heure d’histoire locale. Gratuit le dimanche.', 'Una hora d’història local. Gratuït els diumenges.', 'Eine Stunde Ortsgeschichte. Sonntags frei.', 'Een uur lokale geschiedenis. Op zondag gratis.') },
    { id: 'old-streets', icon: 'town', tags: ['kidsfun', 'dogs'],
      name: L6('A walk through the old streets', 'Un paseo por las calles antiguas', 'Une balade dans les vieilles rues', 'Un passeig pels carrers antics', 'Ein Spaziergang durch die Altstadt', 'Een wandeling door de oude straatjes'),
      description: L6('Best at dusk, when the squares fill up.', 'Mejor al atardecer, cuando se llenan las plazas.', 'Plus beau le soir, quand les places se remplissent.', 'Millor al vespre, quan les places s’omplen.', 'Am schönsten abends, wenn sich die Plätze füllen.', 'Het mooist ’s avonds, als de pleinen vollopen.') },
    { id: 'vineyard', icon: 'wine', tags: [], schedule: [{ days: ['sat'], open: '10:00', close: '13:00' }],
      name: L6('A small family vineyard', 'Una pequeña bodega familiar', 'Un petit domaine familial', 'Un petit celler familiar', 'Ein kleines Familienweingut', 'Een kleine familiewijngaard'),
      description: L6('A tasting on Saturday mornings. Book a day ahead.', 'Cata los sábados por la mañana. Reserva un día antes.', 'Dégustation le samedi matin. Réservez la veille.', 'Tast els dissabtes al matí. Reserva el dia abans.', 'Weinprobe am Samstagvormittag. Einen Tag vorher buchen.', 'Proeverij op zaterdagochtend. Boek een dag vooraf.') },
  ],
};
// The Markets page's lead, which in the engine says distances are by road from the house: here there are none.
const MK_LEAD = L6('The weekly markets near the house.', 'Los mercados semanales cerca de la casa.', 'Les marchés de la semaine près de la maison.', 'Els mercats setmanals a prop de la casa.', 'Die Märkte in der Nähe des Hauses.', 'De weekmarkten bij het huis.');

// Every English text of the answers in the five other languages (the generator's own lines it says itself).
export const TR = {
  'A bright house with a garden and a pool. Cook outside on the patio, then rest in the shade.': { es: 'Una casa luminosa con jardín y piscina. Cocina fuera en el patio y luego descansa a la sombra.', fr: 'Une maison lumineuse avec jardin et piscine. Cuisinez dehors sur le patio, puis reposez-vous à l’ombre.', ca: 'Una casa lluminosa amb jardí i piscina. Cuina a fora al pati i després descansa a l’ombra.', de: 'Ein helles Haus mit Garten und Pool. Koch draußen auf der Terrasse und ruh dich dann im Schatten aus.', nl: 'Een licht huis met tuin en zwembad. Kook buiten op het terras en rust daarna uit in de schaduw.' },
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

// The row's content, made ready for the first page: every position out (no map, no place), the name in each language, the
// cover at Ca La Kimberly's crop, the files at /g-app/sample/.
export function finish(row) {
  const c = row.content;
  c.site.slug = 'sample'; c.site.storageKey = 'sample-garden-house'; c.assetBase = ASSET_BASE; c.favicon = false;
  c.site.description = 'A sample guest guide.';
  delete c.site.shareImage; delete c.site.previewImages;
  const h = c.files.house;
  delete h.lat; delete h.lng; delete h.country; delete h.listing;
  h.cover = 'photo'; h.photoPos = '60% 50%';   // Ca La Kimberly's cover, as its guide shows it (sites/ca-la-kimberly/content/house.json)
  for (const [l, o] of Object.entries(c.i18n)) { o.appName = NAME[l]; o.houseName = NAME[l]; o.brandSub = ''; }
  c.site.name = NAME.en; c.site.names = NAME;   // the viewer shows the name in the language the frame asks for (?lang)
  // Emergencies: 112 (the generator's minimum), then a pharmacy and a doctor said in general words, with no name and no
  // number, so that the page reads as a real one does without pointing at any country's services.
  const health = c.files.emergency.groups.find(g => g.id === 'health');
  health.items = HEALTH;
  // The places around the house: their point (the house's, for the content check) out; nomap stays.
  for (const it of [...c.files.markets.markets, ...c.files.restaurants.items, ...c.files.todo.items]) { delete it.lat; delete it.lng; }
  return row;
}

// AROUND written as a guide's own files (content/markets.json, restaurants.json, todo.json; their schema: Ca La Kimberly's),
// with their sections in the generator's order and their modules on. Each place stands at the house's point only for the
// content check, with nomap (no pin, no distance), and finish takes the point out.
function addAround(dir, at) {
  const kinds = JSON.parse(readFileSync(join(ROOT, 'engine/src/kinds.json'), 'utf8'));
  const tones = JSON.parse(readFileSync(join(ROOT, 'engine/src/groups.json'), 'utf8')).groups;
  const where = { town: '', place: '', lat: at.lat, lng: at.lng, km_from_house: null, nomap: true, flags: [] };
  const place = list => it => { const k = kinds[list][it.icon]; if (!k) throw new Error(`no kind ${it.icon} in kinds.json ${list}`);
    return { id: it.id, name: it.name, type: k.name, ...where, description: it.description, tags: it.tags, icon: it.icon,
      ...(it.schedule ? { schedule: it.schedule } : {}), ...(list === 'todo' && k.group ? { group: k.group, tone: tones[k.group] } : {}) }; };
  const C = f => join(dir, 'content', f + '.json');
  put(C('markets'), { _doc: 'The sample guide\'s markets, in general words (engine/scripts/sample-guide.mjs AROUND). Schema: the markets module (engine/src/modules/markets/README.md).', categories: ['covered', 'street', 'flea', 'antiques', 'events'],
    markets: AROUND.markets.map(m => ({ id: m.id, category: m.category, name: m.name, ...where, schedule: m.schedule, tags: m.tags, description: m.description })) });
  put(C('restaurants'), { _doc: 'The sample guide\'s Eat and drink (sample-guide.mjs AROUND). Schema: the places module (engine/src/modules/places/README.md).', items: AROUND.restaurants.map(place('eat')) });
  put(C('todo'), { _doc: 'The sample guide\'s Things to do (sample-guide.mjs AROUND). Schema: the places module (engine/src/modules/places/README.md).', items: AROUND.todo.map(place('todo')) });
  const secs = JSON.parse(readFileSync(C('sections'), 'utf8'));
  secs.sections.push({ id: 'markets', group: 'area', kind: 'markets', labelKey: 'markets', status: 'live' },
    { id: 'restaurants', group: 'area', kind: 'spots', labelKey: 'barsRestaurants', status: 'live', color: 'restaurants' },
    { id: 'todo', group: 'area', kind: 'spots', labelKey: 'whatToDo', status: 'live', color: 'todo' });
  put(C('sections'), secs);
  const site = JSON.parse(readFileSync(join(dir, 'site.json'), 'utf8'));
  Object.assign(site.modules, { markets: true, restaurants: true, todo: true });
  put(join(dir, 'site.json'), site);
  for (const l of Object.keys(MK_LEAD)) { const f = join(dir, 'i18n', l + '.json'); put(f, { ...JSON.parse(readFileSync(f, 'utf8')), mkLead: MK_LEAD[l] }); }
}

// The files the guide shows, from the site's public folder to the sample's (and so to /g-app/sample/ by build-viewer).
function copyShown(dir) {
  rmSync(DIR_OUT, { recursive: true, force: true });
  const pub = join(dir, 'public');
  const walk = rel => readdirSync(join(pub, rel), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(rel, e.name)) : [join(rel, e.name)]);
  const files = ['house.jpg', 'logo-head.png', ...walk('guide')];
  for (const f of files) { mkdirSync(dirname(join(DIR_OUT, f)), { recursive: true }); copyFileSync(join(pub, f), join(DIR_OUT, f)); }
  return files;
}

function make({ keep = false } = {}) {
  const dir = join(ROOT, 'sites', SLUG);
  if (existsSync(dir)) throw new Error(`sites/${SLUG} exists already: remove it first (this script removes the folder it makes)`);
  const tmp = mkdtempSync(join(tmpdir(), 'sample-guide-'));
  try {
    const sub = join(tmp, 'sub'), noStops = join(tmp, 'nostops'), trf = join(tmp, 'translations.json');
    mkdirSync(noStops, { recursive: true });
    put(join(sub, 'host.json'), { answers: ANSWERS });
    put(join(sub, 'geocode.json'), {});
    // The pictures as a host's uploads (uploads/<id>.json and assets/<id>.<ext>, generate-site.py's own shape).
    UPLOADS.forEach((u, i) => { const id = `up${i}`, ext = u.file.split('.').pop();
      mkdirSync(join(sub, 'assets'), { recursive: true }); copyFileSync(join(CLK, u.file), join(sub, 'assets', `${id}.${ext}`));
      put(join(sub, 'uploads', `${id}.json`), { kind: u.kind, assetId: id, ...(u.room ? { room: u.room, label: u.label } : {}) }); });
    put(trf, TR);
    // The open sea, far from any coast: no country, no station, no stop (STOPS_DIR empty, no STOPS_BASE).
    const env = { STOPS_DIR: noStops, STOPS_BASE: '' }, at = { lat: -30, lng: -20 };
    run('python3', ['engine/scripts/generate-site.py', sub, '--slug', SLUG, '--lat', String(at.lat), '--lng', String(at.lng), '--src', 'en', '--translations', trf], env);
    const left = JSON.parse(readFileSync(join(dir, 'docs/untranslated.json'), 'utf8'));
    if (left.length) throw new Error(`${left.length} texts are not in TR: ${JSON.stringify(left)}`);
    addAround(dir, at);
    const checked = run('node', ['engine/scripts/run.js', 'check', SLUG]);
    console.log(checked.stdout.trim().split('\n').pop());
    const row = finish(JSON.parse(run('node', ['engine/scripts/guide-to-row.mjs', SLUG, '']).stdout));
    const out = { _doc: 'The sample guide in the phone of the maker\'s first page, made by engine/scripts/sample-guide.mjs (never by hand): a made-up house with the look and pictures of a guide of ours and places in general words, with no town, country, position or business in it. content and theme as a guide\'s database row holds them; the Wi-Fi is made up.', ...row };
    const files = copyShown(dir);
    writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
    console.log(`made: ${OUT.slice(ROOT.length + 1)} and ${files.length} pictures`);
    if (keep) console.log(`kept: sites/${SLUG} (remove it after the checks)`);
  } finally {
    if (!keep) rmSync(dir, { recursive: true, force: true });
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { make({ keep: process.argv.includes('--keep') }); } catch (e) { console.error(String(e.message || e)); process.exitCode = 1; }
}
