// Event templates for the offline agents: the run of show, the budget split and the usual hours
// for each kind of event. Data only; the agents in ./offline.ts turn these into a plan.

import type { Currency } from "../types";

export type Kind = "fest" | "workshop" | "party" | "wedding" | "general";

/** A schedule segment: its title, its relative length, and who runs it. */
interface Segment {
  title: string;
  weight: number;
  owner: string;
}

/** A budget share: its category, its percent of spend, what it buys, and how many days ahead to book it. */
interface Share {
  category: string;
  pct: number;
  note: string;
  leadDays: number;
}

const seg = (title: string, weight: number, owner: string): Segment => ({ title, weight, owner });
const share = (category: string, pct: number, note: string, leadDays: number): Share => ({ category, pct, note, leadDays });

/** Which template an event type falls under. */
export function kindOf(eventType: string): Kind {
  const t = eventType.toLowerCase();
  if (/fest|hackathon|conference|summit|expo|carnival|tournament|sports/.test(t)) return "fest";
  if (/workshop|seminar|bootcamp|training|meetup|talk|class|webinar/.test(t)) return "workshop";
  if (/wedding|reception|engagement|marriage/.test(t)) return "wedding";
  if (/birthday|party|anniversary|baby|shower|farewell|reunion|celebration/.test(t)) return "party";
  return "general";
}

export const HOURS: Record<Kind, [string, string]> = {
  fest: ["09:00", "18:00"],
  workshop: ["09:30", "16:30"],
  party: ["17:00", "21:00"],
  wedding: ["17:00", "23:00"],
  general: ["10:00", "17:00"],
};

/** The run of show for each kind of event. */
export const SEGMENTS: Record<Kind, Segment[]> = {
  fest: [
    seg("Setup and registration desk", 60, "Volunteer lead"),
    seg("Inauguration", 45, "Host"),
    seg("Competitions block 1", 120, "Event coordinators"),
    seg("Lunch break", 60, "Caterer"),
    seg("Competitions block 2 and workshops", 120, "Event coordinators"),
    seg("Cultural performances", 75, "Cultural lead"),
    seg("Prize distribution and closing", 45, "Host"),
    seg("Cleanup", 15, "Volunteer lead"),
  ],
  workshop: [
    seg("Registration and seating", 30, "Volunteer lead"),
    seg("Welcome and introductions", 20, "Host"),
    seg("Session 1", 90, "Speaker"),
    seg("Tea break", 15, "Caterer"),
    seg("Session 2", 75, "Speaker"),
    seg("Lunch", 45, "Caterer"),
    seg("Hands-on lab", 90, "Speaker"),
    seg("Q&A and feedback", 30, "Host"),
    seg("Wrap-up and certificates", 25, "Host"),
  ],
  party: [
    seg("Decor setup", 45, "Host"),
    seg("Guests arrive, welcome drinks", 30, "Host"),
    seg("Games and activities", 45, "Activity lead"),
    seg("Cake cutting", 20, "Host"),
    seg("Dinner", 60, "Caterer"),
    seg("Music and dancing", 30, "Music lead"),
    seg("Goodbyes and cleanup", 10, "Host"),
  ],
  wedding: [
    seg("Venue setup and decor check", 60, "Decor vendor"),
    seg("Guest arrival and welcome", 30, "Hospitality lead"),
    seg("Ceremony", 60, "Officiant"),
    seg("Family photos", 30, "Photographer"),
    seg("Dinner", 75, "Caterer"),
    seg("Speeches and toasts", 30, "Host"),
    seg("Music and dance", 60, "DJ"),
    seg("Send-off and wrap", 15, "Hospitality lead"),
  ],
  general: [
    seg("Setup", 45, "Volunteer lead"),
    seg("Guest arrival", 30, "Host"),
    seg("Opening", 20, "Host"),
    seg("Main session", 120, "Host"),
    seg("Lunch", 60, "Caterer"),
    seg("Activities", 105, "Activity lead"),
    seg("Closing", 25, "Host"),
    seg("Cleanup", 15, "Volunteer lead"),
  ],
};

/** The budget split for each kind of event. */
export const SHARES: Record<Kind, Share[]> = {
  fest: [
    share("Venue and stage", 20, "Stage, seating and permissions", 30),
    share("Sound and lighting", 15, "PA system, mics, lights", 21),
    share("Food and refreshments", 25, "Lunch and tea for guests", 14),
    share("Prizes and certificates", 12, "Trophies, prize money, certificates", 10),
    share("Marketing and printing", 8, "Posters, social media, banners", 21),
    share("Decoration", 8, "Stage and entrance decor", 10),
    share("Volunteers and logistics", 7, "T-shirts, transport, ID cards", 10),
    share("Safety and first aid", 5, "First-aid kit, security", 7),
  ],
  workshop: [
    share("Venue", 25, "Hall with projector and Wi-Fi", 28),
    share("Food and tea", 30, "Lunch and two tea breaks", 10),
    share("Kits and materials", 20, "Handouts, kits, stationery", 14),
    share("Speaker honorarium", 15, "Speaker fee and travel", 28),
    share("Printing and certificates", 10, "Banners, badges, certificates", 7),
  ],
  party: [
    share("Food and cake", 40, "Dinner, snacks and cake", 10),
    share("Decoration", 20, "Balloons, banners, lights", 7),
    share("Venue", 15, "Hall or terrace booking", 21),
    share("Return gifts", 10, "Small gifts for guests", 7),
    share("Music and games", 10, "Speaker, playlist, game props", 7),
    share("Invitations", 5, "Printed or digital invites", 14),
  ],
  wedding: [
    share("Venue", 30, "Venue hire with seating", 60),
    share("Catering", 35, "Dinner per head", 30),
    share("Decoration and flowers", 12, "Mandap/stage, flowers, lights", 21),
    share("Photography", 10, "Photographer for the evening", 30),
    share("Music and DJ", 6, "DJ and sound", 21),
    share("Attire and makeup", 5, "Outfits and makeup artist", 21),
    share("Invitations", 2, "Cards and digital invites", 30),
  ],
  general: [
    share("Venue", 25, "Venue hire", 21),
    share("Food", 30, "Meals and refreshments", 10),
    share("Equipment and AV", 15, "Projector, sound, chairs", 14),
    share("Decoration", 10, "Basic decor and signage", 7),
    share("Printing and marketing", 10, "Invites, posters, signage", 14),
    share("Logistics", 10, "Transport and supplies", 7),
  ],
};

/** The least food spend per guest that is realistic, per currency. */
export const FOOD_FLOOR: Record<Currency, number> = { INR: 150, USD: 5, EUR: 5, GBP: 4 };
