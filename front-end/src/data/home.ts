const candidateJobs = { label: 'Find Jobs', href: '/candidate/jobs' };
const recruiterJobs = { label: 'Manage Jobs', href: '/recruiter/jobs' };
const hireTalent = { label: 'Hire Talent', href: '/sign-up?role=RECRUITER' };
const myApplications = { label: 'My Applications', href: '/candidate/applications' };

export const homeContent = {
  guest: {
    hero: {
      title: 'Connecting Talent with Opportunity.',
      description: 'KhdimaLink brings candidates and recruiters together. Discover opportunities, find talent, and make hiring easier.',
      primary: candidateJobs,
      secondary: hireTalent,
    },
    banner: {
      title: 'Your Next Opportunity Starts Here.',
      description: "Whether you're looking for a job or building a team, KhdimaLink helps you take the next step.",
      primary: candidateJobs,
      secondary: { ...hireTalent, label: 'Start Hiring' },
    },
  },
  CANDIDATE: {
    hero: {
      title: 'Find Your Next Opportunity.',
      description: 'Explore jobs, manage your applications, and stay connected with recruiters.',
      primary: candidateJobs,
      secondary: myApplications,
    },
    banner: {
      title: 'Ready for Your Next Opportunity?',
      description: 'Explore available jobs and take the next step in your career.',
      primary: { ...candidateJobs, label: 'Explore Jobs' },
      secondary: myApplications,
    },
  },
  RECRUITER: {
    hero: {
      title: 'Build Your Next Great Team.',
      description: 'Manage job openings, review applications, and connect with talented candidates.',
      primary: recruiterJobs,
      secondary: { label: 'View Applications', href: '/recruiter/applications' },
    },
    banner: {
      title: 'Find the Talent Your Team Needs.',
      description: 'Manage your openings and connect with qualified candidates.',
      primary: recruiterJobs,
      secondary: { label: 'Review Applications', href: '/recruiter/applications' },
    },
  },
};

export type HomeSection = typeof homeContent.guest.hero;

export const journeys = [
  {
    audience: 'For Candidates',
    title: 'Find Your Next Opportunity',
    description: 'Explore jobs, apply with your CV, and manage your career journey',
    guestSuffix: ' in one place',
    image: '/home-candidate.jpg',
    icon: 'person_search',
    intro: 'Discover opportunities and take the next step in your career.',
    action: { ...candidateJobs, label: 'Explore Jobs' },
    steps: [
      ['search', 'Explore Jobs', 'Find opportunities that match your interests.'],
      ['description', 'Apply with Your CV', 'Submit applications using your professional profile and CV.'],
      ['chat_bubble_outline', 'Connect with Recruiters', 'Communicate with recruiters after shortlisting.'],
      ['event_available', 'Attend Interviews', 'View scheduled interviews and follow your application progress.'],
    ],
  },
  {
    audience: 'For Recruiters',
    title: 'Find the Right Talent',
    description: 'Post jobs, review applications, and connect with candidates',
    guestSuffix: ' to build your team',
    image: '/home-recruiter.jpg',
    icon: 'business_center',
    intro: 'Find qualified candidates and manage your hiring process.',
    action: { ...recruiterJobs, label: 'Start Hiring' },
    steps: [
      ['post_add', 'Post Jobs', 'Create and publish job opportunities.'],
      ['folder_shared', 'Review Applications', 'Review submitted applications and candidate CVs.'],
      ['group_add', 'Connect with Candidates', 'Shortlist candidates and start recruitment conversations.'],
      ['task_alt', 'Make Hiring Decisions', 'Schedule interviews and manage final decisions.'],
    ],
  },
];

export const recruiterSignup = hireTalent.href;
