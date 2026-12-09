import type { Metadata } from "next";
import { Planner } from "@/components/planner/planner";
import { Navbar } from "@/components/site/chrome";
import { Footer } from "@/components/site/footer";
import { SkyBand } from "@/components/site/sky-band";
import { AGENT_META } from "@/lib/agent-meta";
import { AGENT_NAMES } from "@/lib/types";

export const metadata: Metadata = {
  title: "Plan an event · Field Day",
  description: "Enter your event type, date, budget and guest count. Three AI agents plan it, check it and fix it.",
};

/** /app: the planner. */
export default function AppPage() {
  return (
    <>
      <div className="no-print">
        <Navbar
          links={[
            { label: "Home", href: "/" },
            { label: "How it works", href: "/#how" },
          ]}
          secondary={{ label: "FAQ", href: "/#faq" }}
          cta={{ label: "New plan", href: "#planner" }}
        />
      </div>
      <main id="content" className="relative isolate pt-12">
        <SkyBand />
        <Planner
          intro={
            <>
              <p className="kicker rise-in">The planner</p>
              <h1 className="display rise-in mt-4 text-[clamp(2.8rem,6vw,4.8rem)] [animation-delay:80ms]">
                Tell Field Day about your event. They take it from there.
              </h1>
              <p className="rise-in mt-6 max-w-xl text-lg leading-relaxed text-paper/75 [animation-delay:160ms]">
                Four details are enough. Add a note for anything special, like the venue, food or a theme. A plan takes about a minute, and
                you can watch every hand-off while it happens.
              </p>
              <ul className="rise-in mt-8 space-y-3 text-sm [animation-delay:240ms]">
                {AGENT_NAMES.map((key) => {
                  const a = AGENT_META[key];
                  return (
                    <li key={key} className="flex items-center gap-3">
                      <span className={`h-2.5 w-2.5 rounded-full ${a.bg}`} aria-hidden />
                      <span className="font-medium">
                        {a.name} <span className="font-normal text-ash">({a.alias})</span>
                      </span>
                      <span className="text-ash">{a.short}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          }
        />
      </main>
      <div className="no-print">
        <Footer />
      </div>
    </>
  );
}
