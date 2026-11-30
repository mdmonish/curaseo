import type { Issue, SiteFacts, Severity, Category, PageFacts } from "./types";

/**
 * Every check is declared once with its fixed metadata. A check either
 * passes or produces one Issue listing every affected page, so the report
 * says "missing on 11 of 14 pages" instead of 11 separate lines.
 */
interface CheckDef {
  id: string;
  category: Category;
  group: string;
  severity: Severity;
  title: string; // shown when failing
  passTitle: string; // shown in "already passed"
  autoFix: boolean;
  detail: string;
  ownerAction?: string;
}

interface Failure {
  found: string;
  affected?: string[];
  severity?: Severity; // override when the same check can be worse
  title?: string;
}

const GENERIC_TITLES = /^(home|homepage|index|welcome|untitled|untitled document|new page|default)$/i;

export function runChecks(facts: SiteFacts): { issues: Issue[]; passed: { id: string; title: string; category: Category }[] } {
  const issues: Issue[] = [];
  const passed: { id: string; title: string; category: Category }[] = [];
  const pages = facts.pages;
  const total = pages.length;

  const check = (def: CheckDef, failure: Failure | null) => {
    if (!failure) {
      passed.push({ id: def.id, title: def.passTitle, category: def.category });
      return;
    }
    issues.push({
      id: def.id,
      category: def.category,
      group: def.group,
      severity: failure.severity ?? def.severity,
      title: failure.title ?? def.title,
      found: failure.found,
      detail: def.detail,
      affected: failure.affected ?? ["*"],
      autoFix: def.autoFix,
      ownerAction: def.ownerAction,
    });
  };
  const pagesWhere = (pred: (p: PageFacts) => boolean) => pages.filter(pred).map((p) => p.path);
  const ofPages = (n: number) => `${n} of ${total} page${total === 1 ? "" : "s"}`;
  const indexable = pages.filter((p) => !/noindex/i.test(p.metaRobots ?? ""));

  // ---------- SEO: meta ----------
  {
    const missing = pagesWhere((p) => !p.title);
    const generic = pagesWhere((p) => !!p.title && (GENERIC_TITLES.test(p.title) || p.title.length < 15));
    const long = pagesWhere((p) => (p.title?.length ?? 0) > 60);
    check(
      { id: "seo.title.missing", category: "seo", group: "meta", severity: "high", autoFix: true,
        title: "Page title missing", passTitle: "Every page has a title",
        detail: "The title is the strongest on-page signal and the blue headline in Google results. We write one for each page from its content." },
      missing.length ? { found: `Missing on ${ofPages(missing.length)}`, affected: missing } : null,
    );
    check(
      { id: "seo.title.weak", category: "seo", group: "meta", severity: "high", autoFix: true,
        title: "Page titles too short or generic", passTitle: "Titles are descriptive",
        detail: "Titles like \"Home\" tell Google nothing. We rebuild them as page topic, business name and location." },
      generic.length ? { found: `${ofPages(generic.length)}, e.g. "${pages.find((p) => p.path === generic[0])?.title}"`, affected: generic } : null,
    );
    check(
      { id: "seo.title.long", category: "seo", group: "meta", severity: "low", autoFix: true,
        title: "Page titles too long", passTitle: "Titles fit in search results",
        detail: "Google cuts titles at about 60 characters. We shorten them at a word boundary, keeping the important part first." },
      long.length ? { found: `Over 60 characters on ${ofPages(long.length)}`, affected: long } : null,
    );
    const dupTitles = duplicates(pages, (p) => p.title);
    check(
      { id: "seo.title.duplicate", category: "seo", group: "meta", severity: "medium", autoFix: true,
        title: "Several pages share the same title", passTitle: "Titles are unique",
        detail: "Identical titles make pages compete with each other. We make each one specific to its page." },
      dupTitles.length ? { found: `${dupTitles.length} pages use a repeated title`, affected: dupTitles } : null,
    );

    const noDesc = pagesWhere((p) => !p.metaDescription);
    const badDesc = pagesWhere((p) => !!p.metaDescription && (p.metaDescription.length < 70 || p.metaDescription.length > 160));
    check(
      { id: "seo.description.missing", category: "seo", group: "meta", severity: "high", autoFix: true,
        title: "Meta description missing", passTitle: "Every page has a meta description",
        detail: "Without one, Google writes its own snippet from random page text. We write a 120–155 character summary of each page." },
      noDesc.length ? { found: `Missing on ${ofPages(noDesc.length)}`, affected: noDesc } : null,
    );
    check(
      { id: "seo.description.length", category: "seo", group: "meta", severity: "low", autoFix: true,
        title: "Meta descriptions too short or too long", passTitle: "Descriptions are a good length",
        detail: "Descriptions between 70 and 160 characters show fully in results and give a reason to click." },
      badDesc.length ? { found: `Outside 70–160 characters on ${ofPages(badDesc.length)}`, affected: badDesc } : null,
    );
    const dupDesc = duplicates(pages, (p) => p.metaDescription);
    check(
      { id: "seo.description.duplicate", category: "seo", group: "meta", severity: "medium", autoFix: true,
        title: "Several pages share the same description", passTitle: "Descriptions are unique",
        detail: "Repeated descriptions are treated as low quality. We write one per page." },
      dupDesc.length ? { found: `${dupDesc.length} pages use a repeated description`, affected: dupDesc } : null,
    );

    const noLang = pagesWhere((p) => !p.lang);
    check(
      { id: "seo.lang.missing", category: "seo", group: "meta", severity: "low", autoFix: true,
        title: "Page language not declared", passTitle: "Language is declared",
        detail: "The lang attribute helps search engines and screen readers. We add it based on the page text." },
      noLang.length ? { found: `Missing on ${ofPages(noLang.length)}`, affected: noLang } : null,
    );
    const noViewport = pagesWhere((p) => !p.hasViewport);
    check(
      { id: "seo.viewport.missing", category: "seo", group: "mobile", severity: "high", autoFix: false,
        title: "Not set up for mobile screens", passTitle: "Mobile viewport is set",
        detail: "Without a viewport tag, phones show a shrunken desktop page and Google ranks it lower on mobile. Adding it can change your layout, so your developer should add it and check the design.",
        ownerAction: 'Ask your developer to add <meta name="viewport" content="width=device-width, initial-scale=1"> and check the mobile layout.' },
      noViewport.length ? { found: `Missing on ${ofPages(noViewport.length)}`, affected: noViewport } : null,
    );
    const noindexed = pagesWhere((p) => /noindex/i.test(p.metaRobots ?? ""));
    check(
      { id: "seo.noindex", category: "seo", group: "crawl", severity: "high", autoFix: false,
        title: "Pages hidden from Google (noindex)", passTitle: "No pages accidentally hidden",
        detail: "These pages tell search engines not to list them. Sometimes that's intended (thank-you pages), often it's left over from development.",
        ownerAction: "Confirm whether these pages should appear in Google. We'll remove the noindex for the ones you choose." },
      noindexed.length ? { found: `noindex on ${ofPages(noindexed.length)}`, affected: noindexed, severity: noindexed.includes("/") ? "critical" : "high" } : null,
    );
  }

  // ---------- SEO: content ----------
  {
    const noH1 = pagesWhere((p) => p.h1s.length === 0);
    const manyH1 = pagesWhere((p) => p.h1s.length > 1);
    check(
      { id: "seo.h1.missing", category: "seo", group: "content", severity: "medium", autoFix: false,
        title: "No main heading (H1)", passTitle: "Pages have a main heading",
        detail: "The H1 states what a page is about. Adding one changes what visitors see, so you choose the wording.",
        ownerAction: "Add one clear main heading to each listed page. We suggest wording in the report." },
      noH1.length ? { found: `Missing on ${ofPages(noH1.length)}`, affected: noH1 } : null,
    );
    check(
      { id: "seo.h1.multiple", category: "seo", group: "content", severity: "low", autoFix: true,
        title: "More than one main heading", passTitle: "One main heading per page",
        detail: "Several H1s blur the page topic. We change the extra ones to H2 and keep their look identical; if the look would change, we skip the fix." },
      manyH1.length ? { found: `${ofPages(manyH1.length)} have 2 or more H1s`, affected: manyH1 } : null,
    );
    const thin = pagesWhere((p) => p.wordCount < 200 && p.path !== "/");
    check(
      { id: "seo.content.thin", category: "seo", group: "content", severity: "medium", autoFix: false,
        title: "Pages with very little text", passTitle: "Pages have enough content",
        detail: "Pages with under 200 words rarely rank. We can draft text, but only you can confirm what's true about your business.",
        ownerAction: "Add at least 300 words to each listed page: what you offer, prices, areas served, common questions." },
      thin.length ? { found: `Under 200 words on ${ofPages(thin.length)}`, affected: thin } : null,
    );
  }

  // ---------- SEO: crawlability ----------
  {
    check(
      { id: "seo.robots.missing", category: "seo", group: "crawl", severity: "medium", autoFix: true,
        title: "robots.txt is missing", passTitle: "robots.txt exists",
        detail: "We serve a standard robots.txt that allows search engines in and points them to your sitemap." },
      facts.robots.exists ? null : { found: "No /robots.txt file" },
    );
    check(
      { id: "seo.robots.blocks-all", category: "seo", group: "crawl", severity: "critical", autoFix: false,
        title: "robots.txt blocks search engines from the whole site", passTitle: "robots.txt allows crawling",
        detail: "\"Disallow: /\" tells every search engine to stay out. This is usually a leftover from development.",
        ownerAction: "Confirm the site should be public, and we'll replace the rule." },
      facts.robots.disallowAll ? { found: "Disallow: / for all crawlers" } : null,
    );
    check(
      { id: "seo.sitemap.missing", category: "seo", group: "crawl", severity: "high", autoFix: true,
        title: "No sitemap.xml", passTitle: "Sitemap exists",
        detail: "A sitemap lists every page for search engines. We generate it from the crawl, keep it updated and submit it." },
      facts.sitemap.exists ? null : { found: "Google has to guess which pages exist" },
    );
    check(
      { id: "seo.sitemap.not-in-robots", category: "seo", group: "crawl", severity: "low", autoFix: true,
        title: "Sitemap not listed in robots.txt", passTitle: "Sitemap is referenced in robots.txt",
        detail: "Listing the sitemap in robots.txt lets every search engine find it, not just Google." },
      facts.sitemap.exists && facts.robots.exists && facts.robots.sitemaps.length === 0 ? { found: "robots.txt has no Sitemap line" } : null,
    );
    const noCanonical = indexable.filter((p) => !p.canonical).map((p) => p.path);
    check(
      { id: "seo.canonical.missing", category: "seo", group: "crawl", severity: "medium", autoFix: true,
        title: "No canonical tags", passTitle: "Canonical tags set",
        detail: "Canonical tags tell Google which address is the real one when a page is reachable at several, so ranking isn't split." },
      noCanonical.length ? { found: `Missing on ${ofPages(noCanonical.length)}`, affected: noCanonical } : null,
    );
    check(
      { id: "seo.redirects.chain", category: "seo", group: "crawl", severity: "medium", autoFix: true,
        title: "Too many redirects before the homepage loads", passTitle: "Short redirect path",
        detail: "Each extra redirect slows the first visit and wastes crawl budget. We redirect straight to the final address." },
      facts.redirectChain.length > 2 ? { found: `${facts.redirectChain.length} redirects in a row` } : null,
    );
    check(
      { id: "seo.host.inconsistent", category: "seo", group: "crawl", severity: "medium", autoFix: true,
        title: "www and non-www versions both load", passTitle: "One preferred address (www or not)",
        detail: "Google sees two copies of your site. We redirect the other version to your preferred one." },
      facts.alternateHostRedirects === false ? { found: "Both versions return the site without redirecting" } : null,
    );
    check(
      { id: "seo.links.broken", category: "seo", group: "links", severity: "medium", autoFix: false,
        title: "Broken internal links", passTitle: "No broken internal links",
        detail: "Links that lead to errors frustrate visitors and waste crawl time. Tell us where each should point and we redirect it.",
        ownerAction: "Choose a destination for each broken link, or remove the links." },
      facts.brokenLinks.length ? { found: `${facts.brokenLinks.length} link(s) return an error`, affected: facts.brokenLinks.map((b) => new URL(b.url).pathname) } : null,
    );
  }

  // ---------- SEO: images, social, schema ----------
  {
    const imgs = pages.flatMap((p) => p.images.map((i) => ({ ...i, path: p.path })));
    const noAlt = imgs.filter((i) => i.alt === null);
    check(
      { id: "seo.images.alt", category: "seo", group: "images", severity: "medium", autoFix: true,
        title: "Images without a description (alt text)", passTitle: "Images have alt text",
        detail: "Image search and screen readers rely on alt text. We describe each image from its file name and surrounding text; decorative images get an empty alt." },
      noAlt.length ? { found: `${noAlt.length} of ${imgs.length} images`, affected: [...new Set(noAlt.map((i) => i.path))] } : null,
    );
    const noDims = imgs.filter((i) => i.width === null || i.height === null);
    check(
      { id: "seo.images.dimensions", category: "seo", group: "performance", severity: "low", autoFix: false,
        title: "Images without width and height", passTitle: "Images reserve their space",
        detail: "Without size attributes the page jumps while loading, which Google measures as layout shift. Adding sizes can affect layout, so we suggest values for your developer.",
        ownerAction: "Add width and height attributes to the listed images." },
      noDims.length > 3 ? { found: `${noDims.length} images`, affected: [...new Set(noDims.map((i) => i.path))] } : null,
    );
    const noOg = pagesWhere((p) => !p.og["og:title"] || !p.og["og:image"]);
    check(
      { id: "seo.social.og", category: "seo", group: "social", severity: "low", autoFix: true,
        title: "No preview when shared on WhatsApp or social media", passTitle: "Share previews set",
        detail: "Open Graph tags control the title, text and image shown when someone shares your link." },
      noOg.length ? { found: `Missing on ${ofPages(noOg.length)}`, affected: noOg } : null,
    );
    const hasOrgSchema = pages.some((p) => p.jsonLdTypes.some((t) => /Organization|LocalBusiness|Store|Restaurant|Bakery|Dentist|Clinic|Hotel|Service|Agent|Salon|Club|CafeOrCoffeeShop/i.test(t)));
    check(
      { id: "seo.schema.business", category: "seo", group: "schema", severity: "high", autoFix: true,
        title: "No business information for Google (structured data)", passTitle: "Business structured data present",
        detail: "Structured data tells Google your name, contact details and type of business, which feeds local results and the knowledge panel." },
      hasOrgSchema ? null : { found: "No Organization or LocalBusiness schema found" },
    );
    const badJson = pagesWhere((p) => p.jsonLdInvalid > 0);
    check(
      { id: "seo.schema.invalid", category: "seo", group: "schema", severity: "medium", autoFix: false,
        title: "Broken structured data", passTitle: "Structured data is valid",
        detail: "Some JSON-LD blocks can't be read, so Google ignores them.",
        ownerAction: "Remove or repair the broken JSON-LD blocks; we add a valid replacement." },
      badJson.length ? { found: `Invalid JSON-LD on ${ofPages(badJson.length)}`, affected: badJson } : null,
    );
  }

  // ---------- SEO: performance ----------
  {
    check(
      { id: "seo.speed.ttfb", category: "seo", group: "performance", severity: "medium", autoFix: true,
        title: "Server responds slowly", passTitle: "Server responds quickly",
        detail: "We cache pages at the edge, close to visitors, which cuts this wait for most requests." },
      facts.ttfbMs > 800 ? { found: `First byte after ${facts.ttfbMs} ms (aim for under 800 ms)` } : null,
    );
    const lcp = facts.pageSpeed?.lcpMs;
    if (lcp != null) {
      check(
        { id: "seo.speed.lcp", category: "seo", group: "performance", severity: "high", autoFix: true,
          title: "Slow on mobile: main content appears late", passTitle: "Main content loads fast on mobile",
          detail: "We compress and resize images and cache pages at the edge. A slow server or heavy scripts can still hold it back." },
        lcp > 2500 ? { found: `Main content shows after ${(lcp / 1000).toFixed(1)} s (Google recommends under 2.5 s)` } : null,
      );
    }
    check(
      { id: "seo.speed.weight", category: "seo", group: "performance", severity: "medium", autoFix: false,
        title: "Homepage HTML is very large", passTitle: "Homepage size is reasonable",
        detail: "Large HTML usually means inlined data or images. Your developer should move it to separate files.",
        ownerAction: "Ask your developer to reduce inline content in the homepage HTML." },
      facts.homeBytes > 1_500_000 ? { found: `${(facts.homeBytes / 1e6).toFixed(1)} MB of HTML` } : null,
    );
  }

  // ---------- SECURITY ----------
  {
    const h = facts.headers;
    const https = facts.finalUrl.startsWith("https://");
    check(
      { id: "sec.https.none", category: "security", group: "tls", severity: "critical", autoFix: true,
        title: "Site has no HTTPS", passTitle: "Site uses HTTPS",
        detail: "Browsers mark the site as \"Not secure\" and Google ranks it lower. Once connected, we issue a certificate and serve everything over HTTPS." },
      https ? null : { found: "The site only loads over http://" },
    );
    check(
      { id: "sec.https.redirect", category: "security", group: "tls", severity: "high", autoFix: true,
        title: "Site also opens without HTTPS", passTitle: "http redirects to https",
        detail: "Visitors on the http version are unencrypted, and Google sees two copies of the site. We redirect everything to https." },
      https && facts.httpRedirectsToHttps === false ? { found: "http:// loads without redirecting" } : null,
    );
    if (facts.tls) {
      const t = facts.tls;
      check(
        { id: "sec.tls.invalid", category: "security", group: "tls", severity: "critical", autoFix: true,
          title: "SSL certificate is not trusted", passTitle: "SSL certificate is valid",
          detail: "Visitors see a security warning. Once connected, we issue a trusted certificate automatically." },
        !t.ok && t.error ? { found: t.error } : null,
      );
      check(
        { id: "sec.tls.expiring", category: "security", group: "tls", severity: "high", autoFix: true,
          title: "SSL certificate expires soon", passTitle: "SSL certificate not expiring soon",
          detail: "Once connected, we renew certificates automatically, so it never expires." },
        t.daysLeft != null && t.daysLeft < 21 ? { found: `Expires in ${t.daysLeft} days`, severity: t.daysLeft < 7 ? "critical" : "high" } : null,
      );
      check(
        { id: "sec.tls.old", category: "security", group: "tls", severity: "high", autoFix: true,
          title: "Outdated encryption (TLS) version", passTitle: "Modern TLS version",
          detail: "TLS 1.0 and 1.1 have known weaknesses. Our edge only uses TLS 1.2 and 1.3." },
        t.protocol && /TLSv1(\.0|\.1)?$/.test(t.protocol) ? { found: `Using ${t.protocol}` } : null,
      );
    }
    const header = (name: string) => h[name.toLowerCase()];
    check(
      { id: "sec.headers.hsts", category: "security", group: "headers", severity: "high", autoFix: true,
        title: "No HSTS header", passTitle: "HSTS enabled",
        detail: "HSTS tells browsers to always use HTTPS, which stops downgrade attacks on public Wi-Fi. We start with a short duration and raise it once HTTPS is confirmed everywhere." },
      https && !header("strict-transport-security") ? { found: "Strict-Transport-Security header missing" } : null,
    );
    const csp = header("content-security-policy");
    check(
      { id: "sec.headers.csp", category: "security", group: "headers", severity: "medium", autoFix: true,
        title: "No Content Security Policy", passTitle: "Content Security Policy set",
        detail: "A CSP limits which scripts can run, blocking most injected code. We start in report-only mode to learn what your site loads, then enforce it so nothing breaks." },
      csp ? null : { found: "Nothing limits which scripts can run" },
    );
    check(
      { id: "sec.headers.framing", category: "security", group: "headers", severity: "medium", autoFix: true,
        title: "Site can be embedded by other sites (clickjacking)", passTitle: "Framing protection set",
        detail: "Other sites can load yours inside a hidden frame to trick visitors into clicks. We allow framing only by your own site." },
      header("x-frame-options") || /frame-ancestors/i.test(csp ?? "") ? null : { found: "No X-Frame-Options or frame-ancestors" },
    );
    check(
      { id: "sec.headers.nosniff", category: "security", group: "headers", severity: "low", autoFix: true,
        title: "No X-Content-Type-Options header", passTitle: "MIME sniffing disabled",
        detail: "Stops browsers from guessing file types, which some attacks rely on." },
      header("x-content-type-options") ? null : { found: "Header missing" },
    );
    check(
      { id: "sec.headers.referrer", category: "security", group: "headers", severity: "low", autoFix: true,
        title: "No Referrer-Policy header", passTitle: "Referrer policy set",
        detail: "Limits how much of your page addresses are shared with other sites." },
      header("referrer-policy") ? null : { found: "Header missing" },
    );
    check(
      { id: "sec.headers.permissions", category: "security", group: "headers", severity: "low", autoFix: true,
        title: "No Permissions-Policy header", passTitle: "Permissions policy set",
        detail: "Blocks embedded content from using the camera, microphone or location without reason." },
      header("permissions-policy") ? null : { found: "Header missing" },
    );
    const leaks = [
      header("server") && /\d/.test(header("server")!) ? `Server: ${header("server")}` : null,
      header("x-powered-by") ? `X-Powered-By: ${header("x-powered-by")}` : null,
      header("x-aspnet-version") ? `X-AspNet-Version: ${header("x-aspnet-version")}` : null,
    ].filter(Boolean) as string[];
    check(
      { id: "sec.headers.leak", category: "security", group: "headers", severity: "low", autoFix: true,
        title: "Server software version is visible", passTitle: "Server versions hidden",
        detail: "Showing exact versions helps attackers look up known weaknesses. We remove these headers." },
      leaks.length ? { found: leaks.join(", ") } : null,
    );
    const weakCookies = facts.setCookies.filter((c) => !/;\s*secure/i.test(c) || !/;\s*httponly/i.test(c) || !/;\s*samesite/i.test(c));
    check(
      { id: "sec.cookies.flags", category: "security", group: "cookies", severity: "medium", autoFix: true,
        title: "Cookies are missing security flags", passTitle: "Cookies are protected",
        detail: "Secure, HttpOnly and SameSite flags stop cookies leaking over http, to scripts, or to other sites. We add them without changing what the cookies store. Cookies your own scripts must read keep working: we leave HttpOnly off those after the learning period." },
      weakCookies.length ? { found: `${weakCookies.length} cookie(s): ${weakCookies.map((c) => c.split("=")[0]).join(", ")}` } : null,
    );
    const mixed = pages.flatMap((p) => p.mixedContent);
    check(
      { id: "sec.mixed-content", category: "security", group: "tls", severity: "high", autoFix: true,
        title: "Insecure http files on secure pages", passTitle: "No mixed content",
        detail: "Loading files over http on an https page breaks the padlock and can be tampered with. We tell browsers to upgrade these requests to https." },
      mixed.length ? { found: `${mixed.length} resource(s) loaded over http`, affected: pagesWhere((p) => p.mixedContent.length > 0) } : null,
    );
    const insecureForms = pagesWhere((p) => p.insecureFormActions.length > 0);
    check(
      { id: "sec.forms.http", category: "security", group: "tls", severity: "high", autoFix: false,
        title: "Forms send data without encryption", passTitle: "Forms submit securely",
        detail: "These forms post to an http:// address, so anything typed can be read in transit.",
        ownerAction: "Change the form action addresses to https://." },
      insecureForms.length ? { found: `${insecureForms.length} page(s) with http form targets`, affected: insecureForms } : null,
    );
    check(
      { id: "sec.exposed-files", category: "security", group: "exposure", severity: "critical", autoFix: true,
        title: "Sensitive files are publicly readable", passTitle: "No sensitive files exposed",
        detail: "Anyone can download these files right now. We block them at the edge the moment you connect.",
        ownerAction: "Because these files were public, change every password and API key they contain, then delete the files from your server." },
      facts.exposedPaths.length ? { found: facts.exposedPaths.map((e) => e.path).join(", "), affected: facts.exposedPaths.map((e) => e.path) } : null,
    );
    const oldJquery = pages
      .flatMap((p) => p.scripts)
      .map((s) => s.match(/jquery[.-]?(\d+)\.(\d+)(?:\.(\d+))?/i))
      .find((m) => m && (Number(m[1]) < 3 || (Number(m[1]) === 3 && Number(m[2]) < 5)));
    check(
      { id: "sec.libs.jquery", category: "security", group: "libraries", severity: "medium", autoFix: false,
        title: "Outdated jQuery with known vulnerabilities", passTitle: "No known-vulnerable jQuery",
        detail: "Versions before 3.5 have published security flaws. Updating can change how the site behaves, so we don't do it silently.",
        ownerAction: "Ask your developer to update jQuery to 3.7 or later and test the site." },
      oldJquery ? { found: `jQuery ${oldJquery[1]}.${oldJquery[2]}${oldJquery[3] ? "." + oldJquery[3] : ""} loaded` } : null,
    );
    const generator = pages.find((p) => p.generator && /\d/.test(p.generator))?.generator;
    check(
      { id: "sec.generator.version", category: "security", group: "headers", severity: "low", autoFix: true,
        title: "Website software version is published", passTitle: "Software version hidden",
        detail: "The generator tag reveals your CMS version. We remove it from pages." },
      generator ? { found: generator } : null,
    );
    if (facts.email?.hasMx) {
      check(
        { id: "sec.email.dmarc", category: "security", group: "email", severity: "medium", autoFix: false,
          title: "No DMARC record for your email", passTitle: "DMARC set for email",
          detail: "Without DMARC, anyone can send email pretending to be from your domain.",
          ownerAction: "Add the DMARC TXT record we show in the connect step at your domain provider." },
        facts.email.dmarc ? null : { found: "No _dmarc TXT record" },
      );
      check(
        { id: "sec.email.spf", category: "security", group: "email", severity: "low", autoFix: false,
          title: "No SPF record for your email", passTitle: "SPF set for email",
          detail: "SPF lists which servers may send your email. Without it, your messages are more likely to land in spam.",
          ownerAction: "Add an SPF TXT record from your email provider's instructions." },
        facts.email.spf ? null : { found: "No v=spf1 TXT record" },
      );
    }
  }

  return { issues, passed };
}

function duplicates(pages: PageFacts[], key: (p: PageFacts) => string | null): string[] {
  const groups = new Map<string, string[]>();
  for (const p of pages) {
    const k = key(p)?.toLowerCase();
    if (!k) continue;
    groups.set(k, [...(groups.get(k) ?? []), p.path]);
  }
  return [...groups.values()].filter((g) => g.length > 1).flat();
}
