import Link from "next/link";
import Page from "@/components/ui/Page";

export const metadata = { title: "Privacy" };

const SECTIONS = [
  {
    title: "What we collect",
    body: [
      "Your name, email, phone number, where you live, major, class year, pronouns if you share them, and how you heard about rush.",
      "The photo you take or upload, which rush nights you check in to, and the times you could interview (PIS). If you interview with us, the time you're given.",
      "We do not ask for your GTID, a password or anything from your other accounts.",
    ],
  },
  {
    title: "Who sees it",
    body: [
      "Brothers of the Epsilon Sigma chapter, during rush, so they can remember who they met and run interviews and check-in. It is not shared outside the chapter and it is never sold.",
      "Brothers do not see your email sign-in codes. Your check-in QR code only works for a signed-in brother at the door.",
    ],
  },
  {
    title: "How long we keep it",
    body: [
      "After rush, once the new pledge class is formed, everything from rush is deleted: registrations, photos, interview times, check-ins and brothers' notes.",
      "If you accept a bid, we keep your name, email and photo to set up your member account. Nothing else carries over.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <Page eyebrow="Rush" title="Privacy" description="What we collect when you register for rush, who sees it, and how to delete it.">
      <div className="space-y-10">
        {SECTIONS.map((section) => (
          <section key={section.title}>
            <h2 className="font-display text-base uppercase tracking-[0.14em] text-navy">{section.title}</h2>
            <div className="mt-3 space-y-3 leading-relaxed text-ink-soft">
              {section.body.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </section>
        ))}
        <section>
          <h2 className="font-display text-base uppercase tracking-[0.14em] text-navy">Delete it now</h2>
          <p className="mt-3 leading-relaxed text-ink-soft">
            You can withdraw at any time.{" "}
            <Link href="/me" className="text-navy underline underline-offset-4">
              Sign in to your registration
            </Link>{" "}
            and choose &ldquo;Withdraw from rush&rdquo; on your profile. Your registration, photo and any interview times are erased right away.
          </p>
        </section>
      </div>
    </Page>
  );
}
