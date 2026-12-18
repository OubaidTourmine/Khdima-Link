import { useContext, useRef, type MouseEvent } from 'react';
import { AuthContext } from '../context/AuthContext';
import { homeContent, recruiterSignup } from '../data/home';
import { Header } from '../components/site/Header';
import { Hero, HomeActions } from '../components/site/Hero';
import { Audience } from '../components/site/Audience';
import { Footer } from '../components/site/Footer';
import { Icon } from '../components/ui/Icon';

export function Home() {
  const user = useContext(AuthContext)?.session?.user;
  const role = user?.role;
  const view = role === 'CANDIDATE' || role === 'RECRUITER' ? role : 'guest';
  const { hero, banner } = homeContent[view];
  const hiringHref = user ? '/recruiter/jobs' : recruiterSignup;
  const notice = useRef<HTMLDialogElement>(null);
  const isCandidate = role === 'CANDIDATE';

  // Show the same account notice for links in the header, cards and footer.
  function handleLink(event: MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element)) return;
    const path = event.target.closest('a')?.pathname;
    if ((isCandidate && path === '/recruiter/jobs') ||
        (role === 'RECRUITER' && path === '/candidate/jobs')) {
      event.preventDefault();
      notice.current?.showModal();
    }
  }

  return (
    <div className="min-h-screen bg-surface font-body-md text-on-surface" onClick={handleLink}>
      <Header user={user} />
      <main className="flex w-full flex-col gap-12 px-4 py-6 sm:gap-16 sm:px-6 sm:py-10">
        <Hero content={hero} welcome={view !== 'guest'} />
        <Audience hiringHref={hiringHref} guest={!user} />
        <section className="flex flex-col gap-6 rounded-2xl border border-outline-variant/30 bg-surface-container-low p-6 sm:p-10 lg:flex-row lg:items-center lg:justify-between lg:p-12">
          <div className="max-w-xl">
            <h2 className="text-2xl font-bold tracking-tight sm:text-[34px] sm:leading-tight">{banner.title}</h2>
            <p className="mt-2 text-lg text-secondary">{banner.description}</p>
          </div>
          <HomeActions content={banner} />
        </section>
      </main>
      <Footer hiringHref={hiringHref} />
      <dialog ref={notice} aria-labelledby="role-title" className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl p-6 text-on-surface shadow-xl backdrop:bg-slate-950/40">
        <form method="dialog">
          <div className="flex items-center justify-between gap-3">
            <h2 id="role-title" className="text-lg font-bold">{isCandidate ? 'Recruiter' : 'Candidate'} Account Required</h2>
            <button aria-label="Close" className="flex p-1"><Icon name="close" /></button>
          </div>
          <p className="my-4 text-secondary">
            {isCandidate
              ? "You're currently signed in as a Candidate. To post jobs or hire talent, please sign out and sign in or register with a Recruiter account."
              : "You're currently signed in as a Recruiter. To apply for jobs as a candidate, please sign out and sign in or register with a Candidate account."}
          </p>
          <button className="rounded-full bg-primary-container px-6 py-3 font-bold">Got it</button>
        </form>
      </dialog>
    </div>
  );
}
