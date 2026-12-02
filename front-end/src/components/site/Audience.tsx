import { AudienceCard } from '../ui/AudienceCard';

// Images for the cards
const candidateIllustration = '/candidate-illustration.png';
const employerIllustration = '/employer-illustration.png';

export function Audience() {
  return (
    <section className="w-full bg-surface px-4 py-6 sm:px-8 md:px-12 lg:px-16">

      {/* Main container */}
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 2xl:max-w-[1600px] md:grid-cols-2">

        {/* Card for candidates */}
        <AudienceCard
          audience="Candidates"
          title="For Candidates"
          description="Build your professional profile, showcase your skills, and get matched directly with top tech opportunities."
          actionLabel="Find Job"
          href="#find-jobs"
          imageSrc={candidateIllustration}
          imageAlt="Candidate working illustration"
        />

        {/* Card for employers */}
        <AudienceCard
          audience="Employers"
          title="For Employers"
          description="Find vetted talent from around the world across engineering, design, product, and executive leadership."
          actionLabel="Post jobs"
          href="#post-job"
          imageSrc={employerIllustration}
          imageAlt="Employer hiring illustration"
          tone="light"
        />

      </div>
    </section>
  );
}



