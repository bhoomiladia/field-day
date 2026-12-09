import { Navbar, ScrollProgress } from "@/components/site/chrome";
import { Footer } from "@/components/site/footer";
import { CTA, FAQ, UseCases } from "@/components/site/sections/closing";
import { Hero } from "@/components/site/sections/hero";
import { Features, Manifesto, Showcase, Stats } from "@/components/site/sections/story";
import { SmoothScroll } from "@/components/site/smooth-scroll";
import { Hills, Ribbon, SunriseScene } from "@/components/site/transitions";
import { site } from "@/lib/landing";

/**
 * The landing page. All copy lives in lib/landing.ts.
 * Only the manifesto pins (its words go from grey to ink); everything else keeps scrolling.
 * Hills, Ribbon and SunriseScene carry you between sections, using the hero's landscape.
 */
export default function Home() {
  return (
    <>
      <SmoothScroll />
      <ScrollProgress />
      <Navbar />
      <main id="content" className="overflow-x-clip">
        <Hero />
        <Showcase />
        <Ribbon words={site.ribbons.stack} />
        <Manifesto />
        <Hills into="bg-2" />
        <Features />
        <Hills into="bg" />
        <Stats />
        <SunriseScene title={site.sunrise.title} sub={site.sunrise.sub} />
        <UseCases />
        <Ribbon words={site.ribbons.deliverables} tone="a2" />
        <FAQ />
        <CTA />
      </main>
      <Footer />
    </>
  );
}
