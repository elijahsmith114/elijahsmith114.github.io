// Sawhorse catalog: prices with sources, things you can place, and what professionals charge.
// A price is only listed here if it was seen on the page it links to. Anything else stays empty and the app asks for it.
(function (root, make) { const m = make(); if (typeof module === 'object') module.exports = m; else root.Catalog = m; })(this, function () {
'use strict';
const SEEN = '2027-01-01', HD = 'https://www.homedepot.com/';
const hd = (n, u, p, lo, hi, path, note) => ({ n, u, p, lo, hi, src: 'Home Depot', url: HD + path, seen: SEEN, note });
const none = (n, u, q) => ({ n, u, p: null, q });
const TIMBER = 'b/Lumber-Composites-Pressure-Treated-Lumber/Pressure-Treated-Timber/N-5yc1vZc3srZ1z0zemp', L16 = 'b/Lumber-Composites-Pressure-Treated-Lumber/16-ft/N-5yc1vZc3srZ1z1rkqe';
const BASES = 'b/Building-Materials-Building-Hardware-Post-Brackets-Post-Bases/Simpson-Strong-Tie/6x6/N-5yc1vZc8hsZ615Z1z1aqxv', PANELS = 'b/Building-Materials-Roofing-Roof-Panels/12-ft/N-5yc1vZaq4rZ1z115x8';
const UF = 'b/Electrical-Wire-Outdoor-Electrical-Wires/12-2/N-5yc1vZc57bZ1z1uh23', HB = 'b/Kitchen-Kitchen-Cabinets/Hampton-Bay/Base/N-5yc1vZas87Zp4Z25ecodZ1z118if';
const PRICES = {
  post8: hd('6×6×8 ft ground-contact pine post', 'each', 39.58, 38.68, 39.58, 'b/Lumber-Composites-Pressure-Treated-Lumber/6/N-5yc1vZc3srZ1z0mcqm'),
  post12: hd('6×6×12 ft ground-contact pine post', 'each', 56.08, 51.18, 64.28, TIMBER),
  post16: hd('6×6×16 ft ground-contact pine post', 'each', 70.48, 70.48, 70.48, L16),
  '2x4': none('2×4×16 ft ground-contact pine', 'each', '2x4x16 ground contact pressure treated'),
  '2x6': hd('2×6×16 ft ground-contact pine', 'each', 19.48, 19.48, 19.48, L16),
  '2x8': hd('2×8×16 ft ground-contact pine', 'each', 26.68, 26.68, 26.68, L16),
  '2x10': hd('2×10×16 ft ground-contact pine', 'each', 35.88, 35.88, 37.88, L16),
  '2x12': hd('2×12×16 ft ground-contact pine', 'each', 46.78, 46.78, 46.78, L16),
  '2x8x20': none('2×8×20 ft ground-contact pine', 'each', '2x8x20 ground contact pressure treated'),
  '2x6x20': none('2×6×20 ft ground-contact pine', 'each', '2x6x20 ground contact pressure treated'),
  '2x10x20': none('2×10×20 ft ground-contact pine', 'each', '2x10x20 ground contact pressure treated'),
  '2x12x20': none('2×12×20 ft ground-contact pine', 'each', '2x12x20 ground contact pressure treated'),
  engbeam: none('Engineered beam, treated, sized by an engineer', 'each', 'pressure treated glulam beam'),
  deck54: hd('5/4×6×12 ft treated decking board', 'each', 15.18, 15.18, 15.18, 'b/Lumber-Composites-Pressure-Treated-Lumber/N-5yc1vZc3sr', 'From an older page. Recheck before you buy.'),
  concrete: hd('Concrete mix, 80 lb bag', 'bag', 5.98, 5.31, 6.47, 'b/Building-Materials-Concrete-Cement-Masonry-Concrete/80-lb/N-5yc1vZcdptZ1z1a6zj'),
  gravel: hd('All-purpose gravel, 50 lb bag', 'bag', 5.68, 5.68, 5.68, 'project-seller/concrete-calculator/Quikrete-80-lb-Concrete-Mix-110180/100318511'),
  postbase: hd('Standoff post base for 6×6 (ABU66Z)', 'each', 59.42, 55.92, 59.42, BASES),
  postcap: none('Post-to-beam cap for 6×6, rated for uplift', 'each', 'Simpson 6x6 post cap ZMAX'),
  tie: hd('Hurricane tie (H2.5AZ)', 'each', 0.98, 0.98, 0.98, 'b/Building-Materials-Building-Hardware/Simpson-Strong-Tie/Pick-Up-Today/N-5yc1vZaqzsZ615Z1z175a5'),
  screws: none('Structural screws, nails and bolts', 'lot', 'exterior structural screws'),
  metal: hd('Ribbed steel roof panel, 3×12 ft, 29 gauge', 'each', 54.98, 54.98, 78, PANELS),
  galv: hd('Corrugated galvanized panel, 12 ft', 'each', 42.98, 38.98, 45.98, 'b/Building-Materials-Roofing-Roof-Panels/Galvanized-Steel/N-5yc1vZaq4rZ1z0ugnq'),
  poly: hd('Corrugated polycarbonate panel, 2.2×12 ft', 'each', 39.98, 39.98, 39.98, PANELS),
  roofbits: none('Roof screws, closures and trim', 'lot', 'metal roofing screws closure strips'),
  gutter: none('Gutter, hangers and downspout', 'ft', '5 inch K style aluminum gutter'),
  pipe: none('Perforated drain pipe, 4 in', 'ft', '4 inch perforated drain pipe'), stone: none('Washed drainage stone', 'cu yd', 'drainage stone'), wrap: none('Drain fabric', 'sq ft', 'drainage filter fabric'),
  stain: none('Exterior wood stain', 'gallon', 'semi transparent exterior wood stain'), screen: none('Roll-down insect screen', 'each', 'outdoor roll down insect screen'), curtain: none('Outdoor curtain panel and rod', 'each', 'outdoor curtain panel'), led: none('Outdoor LED strip, driver and channel', 'ft', 'outdoor LED strip light warm white'), sconce: none('Outdoor wall light', 'each', 'outdoor wall sconce'), ceil: none('Tongue and groove ceiling boards', 'sq ft', 'cedar tongue and groove boards'), border: none('Stone edging', 'ft', 'natural stone edging'), pebble: none('River rock border', 'cu ft', 'river rock'),
  step: hd('Concrete step stone, 12×12 in', 'each', 1.87, 1.78, 1.97, 'b/Outdoors-Garden-Center-Landscaping-Supplies-Hardscapes/Pavestone/N-5yc1vZci6gZ411'),
  flag: hd('Natural flagstone', 'sq ft', 11.16, 10.74, 14.22, 'b/Outdoors-Garden-Center-Landscaping-Supplies-Hardscapes-Pavers/Patio/Flagstone/N-5yc1vZbx4bZ1z174sxZ1z1p8o9', 'Listed by the 120 sq ft pallet. A local stone yard can sell less.'),
  brick: none('Reclaimed brick', 'sq ft', 'reclaimed brick pavers'),
  base: hd('Paver base, 0.5 cu ft bag', 'bag', 6.47, 5.82, 6.47, 'b/Outdoors-Garden-Center-Landscaping-Supplies-Hardscapes/Paver-Base/N-5yc1vZci6gZ1z0rv0q', 'Bulk crushed stone by the yard is usually cheaper at this size. Get a local quote.'),
  sand: hd('Paver sand, 0.5 cu ft bag', 'bag', 5.97, 5.47, 5.97, 'p/0-5-cu-ft-Paver-Sand-98000/100343385'),
  joint: hd('Paver joint sand, 35 lb', 'bag', 29.97, 29.97, 29.97, 'b/Outdoors-Garden-Center-Landscaping-Supplies/Sand/N-5yc1vZbx51Z1z0u6r2'),
  edging: none('Flexible paver edging with spikes', 'ft', 'flexible paver edging'),
  fabric: none('Geotextile fabric', 'sq ft', 'geotextile fabric under pavers'),
  uf12: hd('12/2 UF-B direct-burial cable, 100 ft', 'roll', 152, 124, 165, UF),
  uf10: hd('10/2 UF-B direct-burial cable, 100 ft', 'roll', 220, 169, 220, 'b/Electrical-Wire-Outdoor-Electrical-Wires/Outdoor/N-5yc1vZc57bZ1z17lkr'),
  gfci: none('Weather-resistant GFCI outlet, box and in-use cover', 'each', 'weather resistant GFCI outlet in use cover'),
  subpanel: none('Outdoor subpanel, feeder and ground rod', 'lot', 'outdoor subpanel 60 amp'),
  lights: hd('LED string lights, 48 ft', 'string', 29.97, 29.97, 39.97, 'b/Lighting-String-Lights/N-5yc1vZcdpx'),
  hanger: none('Joist hanger', 'each', 'ZMAX joist hanger'),
  rail: none('Deck railing', 'ft', 'deck railing kit'),
  base30: hd('Base cabinet, 30 in, white shaker', 'each', 269, 249, 269, HB),
  base36: hd('Base cabinet, 36 in, white shaker', 'each', 289, 269, 289, HB),
  sink36: hd('Sink base cabinet, 36 in, white shaker', 'each', 279, 279, 279, 'b/Kitchen/Hampton-Bay/N-5yc1vZar4iZp4'),
  wall30: hd('Wall cabinet, 30×30 in, white', 'each', 219, 219, 219, 'b/Kitchen-Kitchen-Cabinets/Hampton-Bay/N-5yc1vZas87Zp4'),
  vanity36: hd('Vanity cabinet, 36 in, no top', 'each', 258, 200, 258, 'b/Kitchen-Kitchen-Cabinets/Hampton-Bay/Bath-Sink-Base/N-5yc1vZas87Zp4Z1z20yvl'),
  quartz: { n: 'Quartz countertop, installed', u: 'sq ft', p: 68.5, lo: 52, hi: 85, src: 'Slabwise, Atlanta', url: 'https://slabwise.com/locations/countertop-cost-atlanta', seen: SEEN, note: 'Middle of the published Atlanta range. Includes installation.' },
  floor: none('Flooring material', 'sq ft', 'waterproof vinyl plank flooring'),
  walltile: none('Wall tile', 'sq ft', 'ceramic wall tile'),
  tilekit: none('Waterproofing, mortar and grout', 'lot', 'shower waterproofing kit'),
  paint: none('Wall paint', 'gallon', 'interior paint gallon'),
  fan: none('Bath exhaust fan', 'each', 'bath exhaust fan 80 cfm'),
  roomelec: none('Outlets, breakers, wire and boxes', 'lot', 'AFCI GFCI breaker 20 amp'),
  roomplumb: none('Supply lines, valves, traps and drains', 'lot', 'PEX plumbing kit')
};
// What contractors charge. Same rule: each range comes from the page it links to.
const PRO = {
  pavilion: { n: 'Pavilion frame and roof', u: 'sq ft', lo: 35, hi: 75, src: 'HomeGuide and Riehl Structures', url: 'https://homeguide.com/costs/pavilion-cost', note: 'National range. Small or unusual shapes often cost more per square foot.' },
  pergola: { n: 'Open frame, no roof panels', u: 'sq ft', lo: 25, hi: 40, src: 'Riehl Structures', url: 'https://riehlstructures.com/cost-to-build-a-custom-pavilion-complete-pricing-guide/', note: 'National range for a basic open-air pavilion in treated lumber.' },
  patioConc: { n: 'Concrete pavers, installed', u: 'sq ft', lo: 15, hi: 26, src: 'Atlanta masonry contractor', url: 'https://masonryatlantaga.com/paver-patios/' },
  patioBrick: { n: 'Clay brick, installed', u: 'sq ft', lo: 20, hi: 34, src: 'Atlanta masonry contractor', url: 'https://masonryatlantaga.com/paver-patios/' },
  patioFlag: { n: 'Natural stone, installed', u: 'sq ft', lo: 26, hi: 50, src: 'Atlanta masonry contractor', url: 'https://masonryatlantaga.com/paver-patios/' },
  grade: { n: 'Regrading', u: 'sq ft', lo: 0.4, hi: 2, src: 'HomeGuide', url: 'https://homeguide.com/costs/pavilion-cost' },
  electrician: { n: 'Electrician', u: 'hour', lo: 65, hi: 110, src: 'EvenQuote, Atlanta 2026', url: 'https://evenquote.com/cost-guide/electrician-cost-atlanta' },
  general: { n: 'General contractor labor', u: 'hour', lo: 75, hi: 95, src: 'BuildZoom figure quoted by Duluth Home Renovations', url: 'https://duluthhomerenovations.com/' },
  deck: { n: 'Wood deck', u: 'sq ft', lo: 50, hi: 64, src: '2025 Cost vs. Value, quoted by 10 Federal', url: 'https://10federalstorage.com/blog/home-improvements-that-add-value', note: 'National average of $18,263, taken as a 320 sq ft deck, give or take 12 percent.' },
  kitchen: { n: 'Mid-range kitchen remodel', u: 'sq ft', lo: 193, hi: 337, src: 'Atlanta Home Upgrades', url: 'https://atlantahomeupgrades.com/cost-guide/', note: 'From $29,000 to $50,500 for 150 sq ft.' },
  bath: { n: 'Full bathroom remodel', u: 'sq ft', lo: 242, hi: 433, src: 'Atlanta Home Upgrades', url: 'https://atlantahomeupgrades.com/cost-guide/', note: 'From $14,500 to $26,000 for 60 sq ft.' }
};
// Things you can place. w, d, h in feet. z: height off the floor. watt: planning load.
const o = (n, g, w, d, h, c, b, x = {}) => ({ n, g, w, d, h, c, b, ...x });
const OBJECTS = {
  bar: o('Outdoor bar', 'Bar and dining', 6, 2, 3.5, '#8a5a34', 'bar', { elec: 1500 }), stool: o('Bar stool', 'Bar and dining', 1.3, 1.3, 2.5, '#6d4526', 'stool'),
  table: o('Dining table, seats 4', 'Bar and dining', 4, 3, 2.5, '#95653a', 'table'), round: o('Round table', 'Bar and dining', 3.5, 3.5, 2.5, '#95653a', 'round'), chair: o('Chair', 'Bar and dining', 1.5, 1.6, 2.9, '#7b5230', 'chair'), bench: o('Bench', 'Bar and dining', 4, 1.2, 1.5, '#7b5230', 'bench'),
  cooler: o('Outdoor fridge', 'Bar and dining', 2, 2, 2.9, '#8e979c', 'fridge', { watt: 150 }), grill: o('Grill', 'Bar and dining', 4.5, 2, 3.8, '#33383b', 'grill', { fire: 10 }), barsink: o('Bar sink', 'Bar and dining', 1.5, 1.5, 3, '#9aa4a9', 'sink', { plumb: 1 }),
  sofa: o('Outdoor sofa', 'Lounge', 6, 2.8, 2.5, '#b9674a', 'sofa'), lounge: o('Lounge chair', 'Lounge', 2.6, 2.7, 2.6, '#3f7f78', 'lounge'), coffee: o('Low table', 'Lounge', 3, 2, 1.3, '#7b5230', 'bench'), rug: o('Outdoor rug', 'Lounge', 7, 5, 0.04, '#a8452f', 'rug'), firepit: o('Fire pit', 'Lounge', 3, 3, 1.4, '#6b6f70', 'firepit', { fire: 10 }),
  wallbar: o('Wall bar, wood slats and shelves', 'Bar and dining', 7, 2, 6.6, '#3a3029', 'wallbar', { elec: 1500 }), stonebar: o('Wall bar, stone front and shelves', 'Bar and dining', 7, 2, 6.6, '#a39a8b', 'wallbar', { elec: 1500 }), long: o('Long dining table, seats 6', 'Bar and dining', 6.5, 3, 2.5, '#8a5a34', 'table'),
  sectional: o('L-shaped sofa', 'Lounge', 7.5, 7.5, 2.6, '#d8cdbb', 'sectional'), daybed: o('Built-in bench with cushions', 'Lounge', 6, 2.3, 2.6, '#d8cdbb', 'daybed'), ledfire: o('Flame-effect table, no open fire', 'Lounge', 3.2, 3.2, 1.3, '#77736d', 'ledfire', { watt: 60 }), firetable: o('Gas fire table', 'Lounge', 3.2, 3.2, 1.3, '#77736d', 'ledfire', { fire: 10 }), pouf: o('Pouf', 'Lounge', 1.8, 1.8, 1.3, '#8c5536', 'pouf'), wicker: o('Woven chair', 'Lounge', 2.5, 2.6, 2.8, '#a87c4f', 'wicker'),
  pendant: o('Woven pendant light', 'Plants and light', 1.6, 1.6, 2, '#b98a52', 'pendant', { hung: 1, watt: 10 }), fern: o('Fern', 'Plants and light', 2.2, 2.2, 1.9, '#4b8a42', 'fern'), urn: o('Large clay urn with plant', 'Plants and light', 2, 2, 4, '#a5623c', 'urn'), path: o('Path light', 'Plants and light', 0.5, 0.5, 1.6, '#2c2f30', 'path', { watt: 4, yard: 1 }),
  hang: o('Hanging plant', 'Plants and light', 1.3, 1.3, 1.8, '#4b8a42', 'hang', { hung: 1 }), planter: o('Planter', 'Plants and light', 1.6, 1.6, 2.6, '#4b8a42', 'planter'), shrub: o('Shrub', 'Plants and light', 3, 3, 3, '#3f7a3a', 'shrub'), tree: o('Existing tree', 'Plants and light', 2, 2, 34, '#5a4331', 'tree', { site: 1 }), lantern: o('Lantern', 'Plants and light', 0.7, 0.7, 1.3, '#d99b3b', 'lantern'), cfan: o('Ceiling fan', 'Plants and light', 4.3, 4.3, 1, '#5d3c22', 'cfan', { watt: 75, hung: 1 }),
  person: o('Person, 5 ft 8 in', 'For scale', 1.6, 1, 5.67, '#3f6f8c', 'person', { ref: 1, site: 1 }), stick: o('Measuring stick, 8 ft', 'For scale', 0.35, 0.35, 8, '#e8b21c', 'stick', { ref: 1, site: 1 }), ply: o('Plywood sheet, 4 × 8 ft', 'For scale', 8, 4, 0.06, '#d9b683', 'ply', { ref: 1, site: 1 }),
  base30: o('Base cabinet 30 in', 'Kitchen', 2.5, 2, 3, '#f1f2ef', 'cab', { price: 'base30', top: 1, wall: 1 }), base36: o('Base cabinet 36 in', 'Kitchen', 3, 2, 3, '#f1f2ef', 'cab', { price: 'base36', top: 1, wall: 1 }), sink36: o('Kitchen sink base 36 in', 'Kitchen', 3, 2, 3, '#f1f2ef', 'cabsink', { price: 'sink36', top: 1, wall: 1, plumb: 1 }), wall30: o('Wall cabinet 30 in', 'Kitchen', 2.5, 1, 2.5, '#f1f2ef', 'wallcab', { price: 'wall30', z: 4.5, wall: 1 }),
  island: o('Kitchen island', 'Kitchen', 5, 3, 3, '#355e52', 'island', { top: 1 }), range: o('Range', 'Kitchen', 2.5, 2.2, 3, '#aeb5b8', 'range', { circuit: 'Range, 240 V', amp: 50, wall: 1 }), fridge: o('Refrigerator', 'Kitchen', 3, 2.6, 5.9, '#b9c0c3', 'fridge', { circuit: 'Refrigerator', amp: 20, wall: 1 }), dish: o('Dishwasher', 'Kitchen', 2, 2, 3, '#aeb5b8', 'dish', { circuit: 'Dishwasher', amp: 20, top: 1, wall: 1, plumb: 1 }),
  vanity: o('Vanity 36 in', 'Bath', 3, 1.8, 2.9, '#6f8f92', 'cabsink', { price: 'vanity36', top: 1, wall: 1, plumb: 1 }), toilet: o('Toilet', 'Bath', 1.5, 2.4, 2.5, '#fafafa', 'toilet', { wall: 1, plumb: 1 }), tub: o('Bathtub', 'Bath', 5, 2.5, 1.7, '#fafafa', 'tub', { wall: 1, plumb: 1, wet: 1 }), shower: o('Shower', 'Bath', 4, 3, 7, '#cfe3e6', 'shower', { wall: 1, plumb: 1, wet: 1 }),
  door: o('Door', 'Openings', 2.7, 0.4, 6.7, '#d9c3a0', 'door', { open: 1, wall: 1 }), window: o('Window', 'Openings', 3, 0.4, 3.5, '#a9cfe0', 'window', { open: 1, z: 3, wall: 1 })
};
const GROUPS = { out: ['Bar and dining', 'Lounge', 'Plants and light', 'For scale'], kitchen: ['Kitchen', 'Bar and dining', 'Openings', 'For scale'], bath: ['Bath', 'Openings', 'For scale'] };
return { PRICES, PRO, OBJECTS, GROUPS, SEEN };
});
