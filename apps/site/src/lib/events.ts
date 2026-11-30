// The list of upcoming events and campouts. To add one, copy a { ... } block,
// paste it, and change the words. Dates are written year-month-day, like
// "2027-01-15". For a one-day event, use the same date for start and end.
// The Events & Campouts page shows them in date order, soonest first.

export type TroopEvent = {
  name: string;
  start: string; // first day, "YYYY-MM-DD"
  end: string; // last day, "YYYY-MM-DD"
  place?: string; // optional: leave it out if you don't know yet
  about?: string; // optional: a sentence about it
};

export const events: TroopEvent[] = [
  {
    name: "Winter Klondike",
    start: "2027-01-22",
    end: "2027-01-24",
    place: "Hamlin, NY",
    about:
      "Our big winter adventure! Scouts camp out in the snow, compete in sled races, and run a bake sale.",
  },
  {
    name: "Cabin Camping & ILST",
    start: "2027-03-19",
    end: "2027-03-22",
    place: "Camp Cutler, Naples, NY",
    about:
      "Cabins, friends, and a long weekend of fun! We'll also complete ILST (Introduction to Leadership Skills for Troops) to build our leadership skills.",
  },
  {
    name: "Court of Honor",
    start: "2027-02-22",
    end: "2027-02-22",
    about:
      "Come celebrate with us! We'll recognize Scouts for the ranks and merit badges they've earned. Families are welcome.",
  },
  {
    name: "May Campout",
    start: "2027-05-21",
    end: "2027-05-23",
    about: "Save the date! We're still planning this one, so check back soon.",
  },
];
