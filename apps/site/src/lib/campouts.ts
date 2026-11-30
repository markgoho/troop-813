// The list of upcoming campouts. To add one, copy a { ... } block, paste it,
// and change the words. Dates are written year-month-day, like "2027-01-15".
// The Campouts page shows them in date order, soonest first.

export type Campout = {
  name: string;
  start: string; // first day, "YYYY-MM-DD"
  end: string; // last day, "YYYY-MM-DD"
  place: string;
  about?: string; // optional: a sentence about the campout
};

export const campouts: Campout[] = [
  {
    name: "Winter Klondike",
    start: "2027-01-22",
    end: "2027-01-24",
    place: "Hamlin, NY",
    about:
      "Brave the cold for a weekend of winter camping, race our sleds, and warm up with treats from the bake sale.",
  },
];
