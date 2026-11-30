// The list of upcoming campouts. To add one, copy a { ... } block, paste it,
// and change the words. Dates are written year-month-day, like "2027-01-15".
// The Campouts page shows them in date order, soonest first.

export type Campout = {
  name: string;
  start: string; // first day, "YYYY-MM-DD"
  end: string; // last day, "YYYY-MM-DD"
  place: string;
  about: string;
};

export const campouts: Campout[] = [
  {
    name: "Example: Winter Cabin Campout",
    start: "2027-01-15",
    end: "2027-01-17",
    place: "Somewhere snowy",
    about: "Sledding, cooking over the fire, and a warm cabin at night.",
  },
  {
    name: "Example: Spring Hike Campout",
    start: "2027-04-16",
    end: "2027-04-18",
    place: "A state park",
    about: "A day hike on Saturday and tents under the stars.",
  },
  {
    name: "Example: Canoe Trip",
    start: "2027-06-11",
    end: "2027-06-13",
    place: "A lake",
    about: "Paddling, swimming and fishing.",
  },
];
