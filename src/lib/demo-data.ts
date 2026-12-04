// Sample content for the frontend prototype. Replace with Lovable Cloud data when the backend is connected.
export const INTERESTS = [
  "Music",
  "Gaming",
  "Anime",
  "Movies",
  "Books",
  "Art",
  "Coding",
  "Fitness",
  "Travel",
  "Food",
  "Photography",
  "K-pop",
  "Fashion",
  "Study buddies",
  "Memes",
  "Science",
];

export type AgeGroup = "teen" | "adult";

export const ROOMS = [
  {
    id: "late-night",
    name: "Late Night Talks",
    topic: "For night owls who can't sleep",
    members: 0,
    group: "adult" as AgeGroup,
  },
  {
    id: "music",
    name: "Music Corner",
    topic: "Share what you're listening to",
    members: 0,
    group: "adult" as AgeGroup,
  },
  {
    id: "study",
    name: "Study Together",
    topic: "Focus sessions and homework help",
    members: 0,
    group: "teen" as AgeGroup,
  },
  {
    id: "gaming",
    name: "Gaming Lounge",
    topic: "Find teammates and talk games",
    members: 0,
    group: "teen" as AgeGroup,
  },
];

export const PREMIUM_PERKS = [
  "Interest-priority matching",
  "Gender & region filters",
  "No ads, ever",
  "Unlimited friend requests",
  "Premium badge on your profile",
];
