"use client";
import Link from "next/link";
import { useEffect, useState, type ComponentProps } from "react";

// A link whose page is fetched ahead of time only once the five tabs have had their turn. Home has about fifteen links, and on
// a slow network they all went in front of the tabs, so the first tap on a tab had to wait.
let ready = false;
export default function LaterLink(props: ComponentProps<typeof Link>) {
  const [go, setGo] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => { ready = true; setGo(true); }, ready ? 0 : 4000);
    return () => clearTimeout(t);
  }, []);
  return <Link {...props} prefetch={go ? undefined : false} />;
}
