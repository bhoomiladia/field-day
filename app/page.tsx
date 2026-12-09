import { Navbar, Preloader, ScrollProgress } from "@/components/site/chrome";
import { Hero } from "@/components/site/sections/hero";
import { Showcase, Manifesto, Features, Stats } from "@/components/site/sections/story";
import { UseCases, FAQ, CTA, Footer } from "@/components/site/sections/closing";
import { Hills, Ribbon, SunriseScene } from "@/components/site/transitions";
import { site } from "@/lib/landing";

/*
  Landing page. All copy lives in lib/landing.ts.
  Only the manifesto pins (its words go from grey to ink); everything else keeps scrolling.
  Hills / Ribbon / SunriseScene carry you between sections, using the hero's landscape.
*/
export default function Home() {
  return (
    <>
      <Preloader />
      <ScrollProgress />
      <Navbar />
      <main id="content" className="overflow-x-clip">
        <Hero />
        <Showcase />
        <Ribbon words={site.marquee} />
        <Manifesto />
        <Hills into="bg-2" />
        <Features />
        <Hills into="bg" />
        <Stats />
        <SunriseScene title="Nothing ships until the skeptic signs off." sub="Examiner checks every draft and sends problems back until the plan holds." />
        <UseCases />
        <Ribbon words={["Schedule", "Budget split", "Checklist", "Review log", "Calendar export"]} tone="a2" />
        <FAQ />
        <CTA />
      </main>
      <Footer />
    </>
  );
}
