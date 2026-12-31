/** The letters in a person's round badge: "Rahul Menon" gives "RM". Anything in brackets is left out. */
export const initials = (name: string) => name.replace(/\(.*?\)/g, '').trim().split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
