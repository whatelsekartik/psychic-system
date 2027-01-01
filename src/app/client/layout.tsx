import type { Metadata } from "next";
import type { ReactNode } from "react";

// Shared review packets live in the URL fragment and are intentionally never
// included in crawler-visible metadata. Use only generic product branding.
const TITLE = "BriefReady — Private client review";
const DESCRIPTION = "Review the requested scope and answer open questions in your browser. Your responses are not submitted automatically.";
const IMAGE = { url: "/briefready-social.png", width: 1200, height: 630, type: "image/png", alt: "BriefReady client review" };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/client" },
  robots: { index: false, follow: false },
  openGraph: {
    type: "website", url: "/client", siteName: "BriefReady", title: TITLE,
    description: DESCRIPTION, images: [IMAGE],
  },
  twitter: {
    card: "summary_large_image", title: TITLE, description: DESCRIPTION,
    images: [{ url: IMAGE.url, alt: IMAGE.alt }],
  },
};

export default function ClientLayout({ children }: { children: ReactNode }) {
  return children;
}
