
import { Header } from '../components/site/Header';
import { Hero } from '../components/site/Hero';
import { Categories } from '../components/site/Categories';
import { Audience } from '../components/site/Audience';
import { Footer } from '../components/site/Footer';

export function Home() {
  return (
    <div className="bg-surface font-body-md text-on-surface min-h-screen">
      <Header />
      <main className="w-full bg-surface pt-[74px]">
        <div className="flex flex-col w-full">
          <Hero />
          <Audience />
          <Categories />
        </div>
      </main>
      <Footer />
    </div>
  );
}
