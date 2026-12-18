import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { LegalDocument, LegalSection } from './LegalDocument';

const topics = [
  {
    title: 'Getting started',
    questions: [
      {
        question: 'Which account should I choose?',
        answer: 'Choose Candidate to search for jobs and submit applications. Choose Recruiter to post jobs, review applicants, and schedule interviews. Select your role on the sign-up page before creating your account.',
      },
      {
        question: 'How do I find my account settings?',
        answer: 'Sign in and open Account settings from your workspace. Candidates and recruiters each have their own settings page.',
      },
    ],
  },
  {
    title: 'Jobs and applications',
    questions: [
      {
        question: 'How do I apply for a job?',
        answer: 'Open a job in your candidate workspace and choose Apply. Select a saved CV or upload a new one. You can add a short note before submitting your application.',
      },
      {
        question: 'Where can I check my application status?',
        answer: 'Open Applications in your candidate workspace and select the job. The application details show its current status.',
      },
      {
        question: 'Will a new CV replace one I already submitted?',
        answer: 'Each application keeps the CV you selected when you submitted it. Choose your updated CV the next time you apply.',
      },
    ],
  },
  {
    title: 'Recruiting and interviews',
    questions: [
      {
        question: 'How do I review applicants for a job?',
        answer: 'Open Jobs in your recruiter workspace and select the applicants for the posting. Open an application to review the submitted CV and any note from the candidate.',
      },
      {
        question: 'When can I message a recruiter?',
        answer: 'Messaging becomes available after a recruiter shortlists your application. Open Messages in your workspace to find the conversation.',
      },
      {
        question: 'Where can I find my interview details?',
        answer: 'Open Interviews and select the scheduled interview. Check the date, time, and time zone, then look for the meeting link or in-person location.',
      },
    ],
  },
  {
    title: 'Privacy and security',
    questions: [
      {
        question: 'Who can see my application?',
        answer: 'Recruiters reviewing the job you applied for can see your submitted CV and application note. You can review your own submissions in Applications.',
      },
      {
        question: 'What should I do if I suspect someone accessed my account?',
        answer: 'Secure the email account you use to sign in and contact support with the date and a description of the activity. Keep passwords, verification codes, and recovery codes private.',
      },
    ],
  },
];

export function HelpFAQ() {
  return (
    <LegalDocument
      eyebrow="Support"
      title="Help & FAQ"
      description="Find answers about your account, job applications, and interviews."
    >
      <div className="space-y-9">
        {topics.map(({ title, questions }, index) => (
          <LegalSection key={title} number={index + 1} title={title}>
            <div className="divide-y divide-outline-variant/25">
              {questions.map(({ question, answer }) => (
                <details key={question} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold text-[#10131A] [&::-webkit-details-marker]:hidden">
                    {question}
                    <span aria-hidden="true" className="flex text-secondary transition-transform group-open:rotate-180">
                      <Icon name="expand_more" />
                    </span>
                  </summary>
                  <p className="max-w-3xl pb-4 text-[#606A7B]">{answer}</p>
                </details>
              ))}
            </div>
          </LegalSection>
        ))}

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-surface-container-low p-5">
          <p className="font-semibold text-[#10131A]">Still need help?</p>
          <Button href="/contact-us" className="gap-2 rounded-lg bg-primary-container px-5 py-3 text-sm font-bold text-on-surface hover:bg-primary-fixed">
            Contact Us
            <span aria-hidden="true" className="flex"><Icon name="arrow_forward" /></span>
          </Button>
        </div>
      </div>
    </LegalDocument>
  );
}
