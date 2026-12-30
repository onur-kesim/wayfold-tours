// The four made-up companies: words, colours and the port each runs on. Their rules are in rules/.
export const SUPPLIERS = {
  coach: {
    folder: "coach", network: "brindle_coaches", agent: "coach_office", name: "Brindle Coaches", thing: "pick-up", things: "pick-up times", booking: "BC-2207",
    strap: "Coaches with drivers, for groups", heading: "Move a pick-up", about: "Coaches for up to 49 people, with a driver, from the airport and around the harbour. Pick-ups from 09:00 to 22:00.",
    does: "You help group leaders find another pick-up time for a booked coach: the start, when the driver has to stop, and the fee.",
    cannot: "This office cannot take new bookings, cancel one, change the route, or say which driver comes.",
    rule: "A driver's day has an end. After that a second driver has to take over, and that costs extra.",
    css: "--main:#0b57e3;--deep:#062f80;--face:Bahnschrift,'DIN Alternate','Roboto Condensed','Segoe UI',sans-serif;--big:Bahnschrift,'DIN Alternate','Roboto Condensed',sans-serif;--caps:uppercase;--weight:700",
  },
  museum: {
    folder: "museum", network: "alder_harbour_museum", agent: "group_desk", name: "Alder Harbour Museum", thing: "group entry", things: "entry times", booking: "MU-318",
    strap: "Boats, nets and the people who used them", heading: "Move a group entry", about: "Open every day from 10:00 to 18:00. Groups enter on the half hour, and the last entry is at 17:00.",
    does: "You help group leaders find another entry time for a booked group: the start and when the museum closes.",
    cannot: "This desk cannot sell new tickets, cancel a visit, book a guide, or keep the museum open longer.",
    rule: "At most 35 people may enter in one half hour. Late entry is possible for a fee.",
    css: "--main:#00705f;--deep:#003f36;--face:Constantia,Georgia,serif;--big:Constantia,Georgia,serif;--caps:none;--weight:700",
  },
  restaurant: {
    folder: "restaurant", network: "tern_and_thyme", agent: "table_host", name: "Tern & Thyme", thing: "group table", things: "table times", booking: "TT-9061",
    strap: "Harbour kitchen", heading: "Move a group table", about: "Dinner from 17:30, last tables at 21:00. A group table is yours for two hours.",
    does: "You help group leaders find another time for a booked group table: the start, how long the table is theirs, and any evening kitchen fee.",
    cannot: "This restaurant's assistant cannot take new bookings, cancel one, change the menu, or promise that a dish is safe for an allergy.",
    rule: "The room seats 60. From 20:30 the kitchen stays on for groups at 5 USD a person.",
    css: "--main:#c92a18;--deep:#7a140a;--face:'Gill Sans MT','Gill Sans',Candara,'Trebuchet MS',sans-serif;--big:'Gill Sans Ultra Bold','Gill Sans MT','Gill Sans',Candara,sans-serif;--caps:none;--weight:700",
  },
  hotel: {
    folder: "hotel", network: "hotel_saltmarsh", agent: "front_desk", name: "Hotel Saltmarsh", thing: "group check-in", things: "check-in times", booking: "HS-4475",
    strap: "Forty rooms by the water", heading: "Move a group check-in", about: "Forty rooms, 78 beds. The front desk checks groups in by appointment, from 15:00 to 23:00.",
    does: "You help group leaders find another check-in time for a booked group: the half hour at the desk, and any night fee.",
    cannot: "This desk cannot take new bookings, cancel rooms, change room types, or say who is staying here.",
    rule: "The desk checks in one group per half hour. From 22:00 a night fee applies.",
    css: "--main:#5a2be0;--deep:#30128a;--face:Corbel,'Segoe UI',sans-serif;--big:Corbel,'Segoe UI Light','Segoe UI',sans-serif;--caps:none;--weight:400",
  },
};
