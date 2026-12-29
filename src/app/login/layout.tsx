import type { Metadata } from "next";

// The sign-in page runs on the phone, so its address for Google is set here.
export const metadata: Metadata = { alternates: { canonical: "/login" } };

export default function LoginLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
