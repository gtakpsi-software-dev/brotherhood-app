import { Tenor_Sans, League_Spartan } from "next/font/google";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import "./globals.css";

const tenor = Tenor_Sans({ variable: "--font-tenor", weight: "400", subsets: ["latin"] });
const spartan = League_Spartan({ variable: "--font-spartan", subsets: ["latin"] });

const TITLE = "Rush | Alpha Kappa Psi | Georgia Tech";
const DESCRIPTION = "Register for rush with the Epsilon Sigma chapter of Alpha Kappa Psi at Georgia Tech.";

export const dynamic = "force-dynamic";

export const metadata = {
  title: { default: TITLE, template: `%s | ${TITLE}` },
  description: DESCRIPTION,
  applicationName: "AKΨ Rush",
  openGraph: { type: "website", siteName: "AKΨ Georgia Tech", title: TITLE, description: DESCRIPTION, locale: "en_US" },
  formatDetection: { telephone: false, email: false, address: false },
  icons: {
    icon: [{ url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#003057",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${tenor.variable} ${spartan.variable} flex min-h-dvh flex-col`}>
        <Header />
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
