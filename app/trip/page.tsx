import { Suspense } from "react";
import { Cta } from "@/components/sections";
import { Footer, Nav } from "@/components/ui";
import TripView from "./TripView";

export const metadata = { title: "Your trip · TripSplit" };

export default function TripPage() {
  return (
    <>
      <Nav />
      <main><Suspense fallback={<div style={{ minHeight: "100vh" }} />}><TripView /></Suspense><Cta /></main>
      <Footer />
    </>
  );
}
