export type SquareType =
  | "go" | "property" | "railroad" | "utility"
  | "tax" | "chance" | "community_chest"
  | "jail" | "go_to_jail" | "free_parking";

export type ColorGroup =
  | "purple" | "light_blue" | "pink" | "orange"
  | "red" | "yellow" | "green" | "dark_blue"
  | null;

export interface Square {
  position: number;
  name: string;
  shortName: string;
  type: SquareType;
  color: ColorGroup;
  price: number | null;
  houseCost: number | null;
  mortgageValue: number | null;
  // rent[0] = no house, rent[1..4] = houses, rent[5] = hotel
  rent: [number, number, number, number, number, number] | null;
  taxAmount: number | null;
}

export const BOARD: Square[] = [
  { position: 0,  name: "Start",            shortName: "START",        type: "go",             color: null,         price: null, houseCost: null, mortgageValue: null, rent: null,                          taxAmount: null },
  { position: 1,  name: "Maple Lane",        shortName: "MAP",  type: "property",       color: "purple",     price: 60,   houseCost: 50,   mortgageValue: 30,   rent: [2,10,30,90,160,250],          taxAmount: null },
  { position: 2,  name: "Community Chest",         shortName: "CC",   type: "community_chest", color: null,        price: null, houseCost: null, mortgageValue: null, rent: null,                          taxAmount: null },
  { position: 3,  name: "Oak Street",        shortName: "OAK",  type: "property",       color: "purple",     price: 60,   houseCost: 50,   mortgageValue: 30,   rent: [4,20,60,180,320,450],         taxAmount: null },
  { position: 4,  name: "Property Tax",      shortName: "TAX",  type: "tax",            color: null,         price: null, houseCost: null, mortgageValue: null, rent: null,                          taxAmount: 200 },
  { position: 5,  name: "North Line",        shortName: "NLN",  type: "railroad",       color: null,         price: 200,  houseCost: null, mortgageValue: 100,  rent: [25,50,100,200,0,0],           taxAmount: null },
  { position: 6,  name: "Pine Avenue",       shortName: "PIN",  type: "property",       color: "light_blue", price: 100,  houseCost: 50,   mortgageValue: 50,   rent: [6,30,90,270,400,550],         taxAmount: null },
  { position: 7,  name: "Chance",       shortName: "CHN",  type: "chance",         color: null,         price: null, houseCost: null, mortgageValue: null, rent: null,                          taxAmount: null },
  { position: 8,  name: "Cedar Drive",       shortName: "CED",  type: "property",       color: "light_blue", price: 100,  houseCost: 50,   mortgageValue: 50,   rent: [6,30,90,270,400,550],         taxAmount: null },
  { position: 9,  name: "Birch Boulevard",   shortName: "BIR",  type: "property",       color: "light_blue", price: 120,  houseCost: 50,   mortgageValue: 60,   rent: [8,40,100,300,450,600],        taxAmount: null },
  { position: 10, name: "Jail / Just Visiting", shortName: "JAIL", type: "jail",          color: null,         price: null, houseCost: null, mortgageValue: null, rent: null,                          taxAmount: null },
  { position: 11, name: "Harbor View",       shortName: "HAR",  type: "property",       color: "pink",       price: 140,  houseCost: 100,  mortgageValue: 70,   rent: [10,50,150,450,625,750],       taxAmount: null },
  { position: 12, name: "Power Grid",        shortName: "PWR",  type: "utility",        color: null,         price: 150,  houseCost: null, mortgageValue: 75,   rent: [0,0,0,0,0,0],                 taxAmount: null },
  { position: 13, name: "Bay Street",        shortName: "BAY",  type: "property",       color: "pink",       price: 140,  houseCost: 100,  mortgageValue: 70,   rent: [10,50,150,450,625,750],       taxAmount: null },
  { position: 14, name: "Marina Drive",      shortName: "MAR",  type: "property",       color: "pink",       price: 160,  houseCost: 100,  mortgageValue: 80,   rent: [12,60,180,500,700,900],       taxAmount: null },
  { position: 15, name: "East Line",         shortName: "ELN",  type: "railroad",       color: null,         price: 200,  houseCost: null, mortgageValue: 100,  rent: [25,50,100,200,0,0],           taxAmount: null },
  { position: 16, name: "Riverside Road",    shortName: "RIV",  type: "property",       color: "orange",     price: 180,  houseCost: 100,  mortgageValue: 90,   rent: [14,70,200,550,750,950],       taxAmount: null },
  { position: 17, name: "Community Chest",         shortName: "CC",   type: "community_chest", color: null,        price: null, houseCost: null, mortgageValue: null, rent: null,                          taxAmount: null },
  { position: 18, name: "Valley Way",        shortName: "VAL",  type: "property",       color: "orange",     price: 180,  houseCost: 100,  mortgageValue: 90,   rent: [14,70,200,550,750,950],       taxAmount: null },
  { position: 19, name: "Summit Street",     shortName: "SUM",  type: "property",       color: "orange",     price: 200,  houseCost: 100,  mortgageValue: 100,  rent: [16,80,220,600,800,1000],      taxAmount: null },
  { position: 20, name: "Central Park",      shortName: "PRK",  type: "free_parking",   color: null,         price: null, houseCost: null, mortgageValue: null, rent: null,                          taxAmount: null },
  { position: 21, name: "Northgate Road",    shortName: "NTH",  type: "property",       color: "red",        price: 220,  houseCost: 150,  mortgageValue: 110,  rent: [18,90,250,700,875,1050],      taxAmount: null },
  { position: 22, name: "Chance",       shortName: "CHN",  type: "chance",         color: null,         price: null, houseCost: null, mortgageValue: null, rent: null,                          taxAmount: null },
  { position: 23, name: "Eastside Avenue",   shortName: "EST",  type: "property",       color: "red",        price: 220,  houseCost: 150,  mortgageValue: 110,  rent: [18,90,250,700,875,1050],      taxAmount: null },
  { position: 24, name: "Midtown Boulevard", shortName: "MID",  type: "property",       color: "red",        price: 240,  houseCost: 150,  mortgageValue: 120,  rent: [20,100,300,750,925,1100],     taxAmount: null },
  { position: 25, name: "South Line",        shortName: "SLN",  type: "railroad",       color: null,         price: 200,  houseCost: null, mortgageValue: 100,  rent: [25,50,100,200,0,0],           taxAmount: null },
  { position: 26, name: "Lakefront Drive",   shortName: "LAK",  type: "property",       color: "yellow",     price: 260,  houseCost: 150,  mortgageValue: 130,  rent: [22,110,330,800,975,1150],     taxAmount: null },
  { position: 27, name: "Parkside Avenue",   shortName: "PKS",  type: "property",       color: "yellow",     price: 260,  houseCost: 150,  mortgageValue: 130,  rent: [22,110,330,800,975,1150],     taxAmount: null },
  { position: 28, name: "City Water",        shortName: "H2O",  type: "utility",        color: null,         price: 150,  houseCost: null, mortgageValue: 75,   rent: [0,0,0,0,0,0],                 taxAmount: null },
  { position: 29, name: "Hilltop Gardens",   shortName: "HLT",  type: "property",       color: "yellow",     price: 280,  houseCost: 150,  mortgageValue: 140,  rent: [24,120,360,850,1025,1200],    taxAmount: null },
  { position: 30, name: "Go To Jail",        shortName: "GTJ",  type: "go_to_jail",     color: null,         price: null, houseCost: null, mortgageValue: null, rent: null,                          taxAmount: null },
  { position: 31, name: "Westport Way",      shortName: "WST",  type: "property",       color: "green",      price: 300,  houseCost: 200,  mortgageValue: 150,  rent: [26,130,390,900,1100,1275],    taxAmount: null },
  { position: 32, name: "Clearwater Court",  shortName: "CLR",  type: "property",       color: "green",      price: 300,  houseCost: 200,  mortgageValue: 150,  rent: [26,130,390,900,1100,1275],    taxAmount: null },
  { position: 33, name: "Community Chest",         shortName: "CC",   type: "community_chest", color: null,        price: null, houseCost: null, mortgageValue: null, rent: null,                          taxAmount: null },
  { position: 34, name: "Capital Square",    shortName: "CAP",  type: "property",       color: "green",      price: 320,  houseCost: 200,  mortgageValue: 160,  rent: [28,150,450,1000,1200,1400],   taxAmount: null },
  { position: 35, name: "West Line",         shortName: "WLN",  type: "railroad",       color: null,         price: 200,  houseCost: null, mortgageValue: 100,  rent: [25,50,100,200,0,0],           taxAmount: null },
  { position: 36, name: "Chance",       shortName: "CHN",  type: "chance",         color: null,         price: null, houseCost: null, mortgageValue: null, rent: null,                          taxAmount: null },
  { position: 37, name: "Skyline Tower",     shortName: "SKY",  type: "property",       color: "dark_blue",  price: 350,  houseCost: 200,  mortgageValue: 175,  rent: [35,175,500,1100,1300,1500],   taxAmount: null },
  { position: 38, name: "Wealth Tax",        shortName: "WTX",  type: "tax",            color: null,         price: null, houseCost: null, mortgageValue: null, rent: null,                          taxAmount: 100 },
  { position: 39, name: "The Grand Plaza",   shortName: "PLZ",  type: "property",       color: "dark_blue",  price: 400,  houseCost: 200,  mortgageValue: 200,  rent: [50,200,600,1400,1700,2000],   taxAmount: null },
];

export const COLOR_GROUPS: Record<string, number[]> = {
  purple: [1, 3],
  light_blue: [6, 8, 9],
  pink: [11, 13, 14],
  orange: [16, 18, 19],
  red: [21, 23, 24],
  yellow: [26, 27, 29],
  green: [31, 32, 34],
  dark_blue: [37, 39],
};

export const RAILROAD_POSITIONS = [5, 15, 25, 35];
export const UTILITY_POSITIONS = [12, 28];

export function squareAt(pos: number): Square {
  return BOARD[pos];
}

export function colorGroupOf(pos: number): number[] {
  const sq = BOARD[pos];
  if (!sq.color) return [];
  return COLOR_GROUPS[sq.color] ?? [];
}

export function nearestRailroad(pos: number): number {
  for (let i = 1; i <= 40; i++) {
    const next = (pos + i) % 40;
    if (RAILROAD_POSITIONS.includes(next)) return next;
  }
  return 5;
}

export function nearestUtility(pos: number): number {
  for (let i = 1; i <= 40; i++) {
    const next = (pos + i) % 40;
    if (UTILITY_POSITIONS.includes(next)) return next;
  }
  return 12;
}
