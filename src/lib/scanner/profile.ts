import type { BusinessProfile, PageFacts } from "./types";

// Category keywords -> schema.org type. Checked against titles, headings and text.
const CATEGORIES: [RegExp, string, string][] = [
  [/\b(bakery|bakers|cakes?|pastr(y|ies))\b/i, "bakery", "Bakery"],
  [/\b(dentist|dental|orthodont)/i, "dental clinic", "Dentist"],
  [/\b(restaurant|dining|cuisine|menu)\b/i, "restaurant", "Restaurant"],
  [/\b(cafe|café|coffee)\b/i, "cafe", "CafeOrCoffeeShop"],
  [/\b(clinic|hospital|doctor|physician)\b/i, "medical clinic", "MedicalClinic"],
  [/\b(salon|spa|beauty|haircut)\b/i, "beauty salon", "BeautySalon"],
  [/\b(gym|fitness|yoga)\b/i, "fitness centre", "HealthClub"],
  [/\b(hotel|resort|homestay)\b/i, "hotel", "Hotel"],
  [/\b(lawyer|advocate|legal|law firm)\b/i, "law firm", "LegalService"],
  [/\b(tuition|coaching|tutor|academy|classes)\b/i, "education", "EducationalOrganization"],
  [/\b(real estate|property|realtor)\b/i, "real estate", "RealEstateAgent"],
  [/\b(shop|store|buy now|add to cart)\b/i, "store", "Store"],
];

/** Business types the owner can choose from, label -> schema.org type. */
export const BUSINESS_TYPES: [string, string][] = [
  ["Business or organization (general)", "Organization"],
  ["Local business (general)", "LocalBusiness"],
  ...CATEGORIES.map(([, label, type]) => [label.charAt(0).toUpperCase() + label.slice(1), type] as [string, string]),
];

const SOCIAL = /(facebook\.com|instagram\.com|twitter\.com|x\.com|linkedin\.com|youtube\.com|pinterest\.com)\//i;
const PHONE = /(?:\+?\d[\d\s-]{8,14}\d)/;

/**
 * Infers who the business is from what is on the site. Every field may be
 * null; generated copy only uses fields that were actually found, and the
 * owner confirms the profile before fixes go live (milestone 2).
 */
export function inferProfile(pages: PageFacts[], host: string): BusinessProfile {
  const home = pages[0];
  const name =
    home?.og["og:site_name"] ??
    splitBrand(home?.title ?? null) ??
    prettifyHost(host);

  const corpus = pages.map((p) => [p.title, p.metaDescription, ...p.headings.map((h) => h.text), p.summary].join(" ")).join(" ");
  const cat = CATEGORIES.find(([re]) => re.test(corpus));
  const sameAs = [...new Set(pages.flatMap((p) => p.links.map((l) => l.href)).filter((h) => SOCIAL.test(h)))].slice(0, 6);

  const telLinks = pages.flatMap((p) => p.telLinks);
  const mailLinks = pages.flatMap((p) => p.mailLinks);
  const phoneFromLink = telLinks[0]?.replace(/^tel:/i, "").trim();
  const phone = phoneFromLink || corpus.match(PHONE)?.[0]?.trim() || null;

  return {
    name,
    category: cat?.[1] ?? null,
    schemaType: cat?.[2] ?? "Organization",
    phone,
    email: mailLinks[0]?.replace(/^mailto:/i, "").split("?")[0] ?? null,
    address: null, // needs the owner, or structured address on the contact page (milestone 2)
    city: null,
    logo: home?.og["og:image"] ?? null,
    sameAs,
  };
}

/** "Home | Sharma Bakery" -> "Sharma Bakery" (the part that looks like a brand). */
function splitBrand(title: string | null): string | null {
  if (!title) return null;
  const parts = title.split(/\s[|–—-]\s/).map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const generic = /^(home|welcome|index|homepage|main)$/i;
  const candidates = parts.filter((p) => !generic.test(p) && p.length <= 40);
  return candidates.sort((a, b) => a.length - b.length)[0] ?? null;
}

export function prettifyHost(host: string): string {
  const base = host.replace(/^www\./, "").split(".")[0] ?? host;
  return base
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}
