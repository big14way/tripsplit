import { Cta, Hero, Proof, Rules, Run, Statement, Trips } from "@/components/sections";
import { Footer, Nav } from "@/components/ui";

export default function Home() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Statement />
        <Trips />
        <Rules />
        <Run />
        <Proof />
        <Cta />
      </main>
      <Footer />
    </>
  );
}
