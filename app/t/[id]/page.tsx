import { Cta } from "@/components/sections";
import { Footer, Nav } from "@/components/ui";
import TripRoom from "./TripRoom";

export const metadata = { title: "Split a trip · TripSplit" };

export default async function TripRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <>
      <Nav />
      <main><TripRoom id={id} /><Cta /></main>
      <Footer />
    </>
  );
}
