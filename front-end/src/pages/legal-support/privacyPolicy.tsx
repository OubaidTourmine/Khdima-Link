import { LegalDocument, LegalSection } from './LegalDocument';

const retentionCategories = [
  'Account information',
  'Saved CVs',
  'Submitted applications',
  'Messages and attachments',
  'Interview records',
  'Technical logs',
];

export function PrivacyPolicy() {
  return (
    <LegalDocument
      title="Privacy Policy"
      description="Learn how KhdimaLink handles your information when you search for jobs or hire talent."
    >
      <div className="pb-7 mb-9 border-b border-outline-variant/25 space-y-3">
        <p>
          KhdimaLink is a recruitment platform that connects candidates with recruiters.
          This Privacy Policy explains how personal information is collected, used, shared,
          stored, and managed when you use our platform.
        </p>
        <p>
          This includes information used to create accounts, build candidate profiles,
          submit job applications, communicate with recruiters, and manage interviews.
        </p>
      </div>

      <div className="space-y-9 [&_strong]:font-semibold [&_strong]:text-[#10131A]">
        <LegalSection number={1} title="About KhdimaLink">
          <p>KhdimaLink helps candidates discover job opportunities and allows recruiters to manage hiring activities.</p>
          <p>For privacy-related questions, users can contact the organization responsible for operating KhdimaLink.</p>
          <div className="rounded-xl bg-surface-container-low border border-outline-variant/30 p-4 sm:p-5 space-y-2 text-sm">
            <p className="font-bold text-[#10131A] text-body-sm uppercase tracking-wider">Operator Details (Pending Confirmation)</p>
            <ul className="space-y-1.5">
              <li><strong>Legal operator name:</strong> [LEGAL ENTITY]</li>
              <li><strong>Contact email:</strong> [PRIVACY CONTACT]</li>
              <li><strong>Business address:</strong> [REGISTERED ADDRESS]</li>
              <li><strong>Registration or data protection details:</strong> [VERIFIED INFORMATION]</li>
            </ul>
          </div>
        </LegalSection>

        <LegalSection number={2} title="Information We Collect">
          <p>We collect and process information needed to operate KhdimaLink's candidate and recruiter features.</p>
          <div className="space-y-4 [&_h3]:text-base [&_h3]:font-bold [&_h3]:text-[#10131A] [&_h3]:mb-1.5">
            <div>
              <h3>Account Information</h3>
              <p className="mb-2">When users register or sign in, KhdimaLink may process:</p>
              <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
                <li>Full name and email address.</li>
                <li>Account role (Candidate or Recruiter).</li>
                <li>Authentication information and account settings.</li>
              </ul>
              <p className="mt-2 text-sm text-[#606A7B]">Password credentials are handled using secure authentication practices and are never stored in plain text.</p>
            </div>

            <div>
              <h3>Candidate Profile Information</h3>
              <p className="mb-2">Candidates may provide information in their workspace profile, including:</p>
              <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
                <li>Professional title, contact information, and location.</li>
                <li>Professional summary, skills, work experience, education, and projects.</li>
                <li>Profile photo, when supported.</li>
              </ul>
            </div>

            <div>
              <h3>CV Information</h3>
              <p className="mb-2">Candidates may upload a CV file to their profile. A CV may contain:</p>
              <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
                <li>Contact information, education, work experience, skills, and professional qualifications.</li>
                <li>Any other information the candidate chooses to include in the document.</li>
              </ul>
              <p className="mt-2 text-sm text-[#606A7B]">Candidates should avoid uploading unnecessary sensitive personal information in their CV.</p>
            </div>

            <div>
              <h3>Job Application Information</h3>
              <p className="mb-2">When a candidate applies for a job, KhdimaLink may process:</p>
              <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
                <li>Selected job posting, submitted CV, and optional application note.</li>
                <li>Application submission details, application status, and recruitment decisions.</li>
              </ul>
            </div>

            <div>
              <h3>Recruiter Information</h3>
              <p className="mb-2">Recruiters may provide:</p>
              <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
                <li>Full name and work email address.</li>
                <li>Company profile information, job postings, and recruitment-related account information.</li>
              </ul>
            </div>

            <div>
              <h3>Messages and Interviews</h3>
              <p className="mb-2">To support hiring communication and scheduling, the platform processes:</p>
              <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
                <li>Messages exchanged between shortlisted candidates and recruiters, including message attachments.</li>
                <li>Interview scheduling details, dates and times, meeting links or locations, interview status, and hiring decisions.</li>
              </ul>
            </div>

            <div>
              <h3>Technical Information</h3>
              <p className="text-[#606A7B]">
                Depending on the live technical implementation, the platform may process basic device,
                browser, server log, security, or session information strictly required to operate and
                protect the service. <strong>[CONFIRM LOGGING &amp; TELEMETRY COLLECTED IN PRODUCTION]</strong>
              </p>
            </div>
          </div>
        </LegalSection>

        <LegalSection number={3} title="How We Use Your Information">
          <p>KhdimaLink uses personal information strictly to provide and maintain its recruitment features, including:</p>
          <ul className="list-disc pl-5 space-y-1.5 text-[#606A7B]">
            <li>Creating and managing candidate and recruiter accounts.</li>
            <li>Authenticating users and maintaining account security.</li>
            <li>Maintaining candidate profiles and saving or managing CVs.</li>
            <li>Submitting job applications and helping recruiters review applications.</li>
            <li>Supporting direct communication between shortlisted candidates and recruiters.</li>
            <li>Scheduling and managing interviews, and sending interview and message notifications.</li>
            <li>Responding to support and account requests, and complying with applicable legal obligations.</li>
          </ul>
        </LegalSection>

        <LegalSection number={4} title="How Information Is Shared">
          <p>
            Access to information on KhdimaLink is structured around each user's role and active recruitment workflow.
            Candidate profiles are not made publicly searchable, and recruiters cannot access private information for every registered candidate.
          </p>
          <div className="space-y-2.5">
            <p>
              <strong>Candidates:</strong> Candidates can view and manage their own profiles, saved CVs, submitted applications,
              interviews, and conversations through their workspace.
            </p>
            <p>
              <strong>Recruiters:</strong> Recruiters may access candidate information submitted in connection with their relevant
              job applications—including the submitted CV and optional application note—according to the platform's access rules,
              as well as their own recruitment conversations and interview records.
            </p>
            <p>
              <strong>Service Providers:</strong> KhdimaLink may rely on technical service providers for hosting, authentication,
              or file storage depending on the deployed system. <strong>[CONFIRM HOSTING, AUTHENTICATION, AND STORAGE PROVIDERS]</strong>
            </p>
            <p><strong>Legal Requests:</strong> Information may be disclosed when required by applicable law or valid legal process, subject to relevant legal protections.</p>
          </div>
        </LegalSection>

        <LegalSection number={5} title="Your CV and Job Applications">
          <div className="rounded-xl bg-surface-container-low border border-outline-variant/30 p-4 sm:p-5 space-y-2">
            <p>Candidates can upload a saved CV to their profile and choose to use it when applying for jobs.</p>
            <p>When a candidate submits an application, the selected CV becomes part of that job application.</p>
            <p><strong>Replacing or deleting the saved profile CV does not automatically change or remove CV copies already submitted with previous applications.</strong></p>
          </div>
          <p className="text-[#606A7B]">Submitted application information continues to be accessed according to the relevant recruitment workflow and applicable data retention rules.</p>
        </LegalSection>

        <LegalSection number={6} title="Messages and Interviews">
          <p>KhdimaLink processes conversation messages and attachments so shortlisted candidates and recruiters can communicate about a specific application.</p>
          <p>When a recruiter schedules an interview, relevant interview details may be displayed to both participants, including:</p>
          <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
            <li>Interview date, time, and time zone.</li>
            <li>Interview type and meeting link or physical location.</li>
            <li>Interview status and updates.</li>
          </ul>
          <p className="text-sm">
            <strong>[TECHNICAL NOTE FOR REVIEW: Confirm message transport/storage protections and whether external meeting tools have separate privacy terms.]</strong>
          </p>
        </LegalSection>

        <LegalSection number={7} title="How We Protect Information">
          <p>
            KhdimaLink uses technical and organizational measures intended to protect personal information against unauthorized access,
            loss, and misuse. The specific safeguards depend on the systems used to operate the platform.
          </p>
          <p className="text-[#606A7B]">
            While we work to protect user information, no online system or electronic storage method can guarantee absolute security.{' '}
            <strong>[CONFIRM IMPLEMENTED SECURITY SAFEGUARDS BEFORE PUBLICATION]</strong>
          </p>
        </LegalSection>

        <LegalSection number={8} title="How Long We Keep Information">
          <p>How long KhdimaLink keeps information depends on account needs, active recruitment workflows, and applicable legal obligations.</p>
          <div className="overflow-x-auto rounded-xl border border-outline-variant/30">
            <table className="w-full text-left border-collapse text-sm" aria-label="Data retention periods">
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant/30 text-[#10131A]">
                  <th scope="col" className="py-3 px-4">Information Category</th>
                  <th scope="col" className="py-3 px-4">Retention Period</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/20 text-[#606A7B]">
                {retentionCategories.map((category) => (
                  <tr key={category}>
                    <th scope="row" className="py-2.5 px-4 font-medium text-[#10131A]">{category}</th>
                    <td className="py-2.5 px-4">[RETENTION PERIOD — TO BE CONFIRMED]</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-[#606A7B]">
            Deleting an account may not automatically remove records that must be retained for lawful purposes or legitimate
            recruitment audit obligations. <strong>[CONFIRM EXACT ACCOUNT DELETION BEHAVIOR]</strong>
          </p>
        </LegalSection>

        <LegalSection number={9} title="Your Privacy Rights">
          <p>Depending on applicable data protection laws, users may have rights regarding their personal information, including:</p>
          <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
            <li>Requesting access to personal information held about them.</li>
            <li>Requesting correction of inaccurate or incomplete information.</li>
            <li>Objecting to certain processing or requesting deletion where applicable.</li>
          </ul>
          <p className="text-[#606A7B]">
            Users can manage their profile and CV directly in their workspace, or submit privacy requests using <strong>[PRIVACY CONTACT]</strong>.
          </p>
        </LegalSection>

        <LegalSection number={10} title="Cookies and Session Information">
          <p>
            KhdimaLink may use authentication or session technologies to keep users signed in and maintain account security.{' '}
            <strong>[CONFIRM SESSION STORAGE / COOKIE MECHANISM AND WHETHER ANY OPTIONAL COOKIES ARE USED]</strong>
          </p>
        </LegalSection>

        <LegalSection number={11} title="International Data Transfers">
          <p>
            User information is stored and processed in <strong>[HOSTING LOCATION / REGION — TO BE CONFIRMED]</strong>.
            If information is transferred across borders, any applicable transfer mechanisms will be documented here once verified.{' '}
            <strong>[CONFIRM INFRASTRUCTURE LOCATIONS AND TRANSFER SAFEGUARDS]</strong>
          </p>
        </LegalSection>

        <LegalSection number={12} title="Changes to This Privacy Policy">
          <p>
            This Privacy Policy may be updated when the platform, legal requirements, or data practices change.
            When updated, the current approved version and effective date will be made available on this page.
          </p>
        </LegalSection>

        <LegalSection number={13} title="Contact Us">
          <p>If you have questions about this Privacy Policy or wish to submit a privacy request, please contact:</p>
          <div className="rounded-xl bg-surface-container-low border border-outline-variant/30 p-4 sm:p-5 space-y-1.5 text-sm">
            <p><strong>Operator:</strong> [LEGAL ENTITY]</p>
            <p><strong>Privacy Contact:</strong> [PRIVACY CONTACT]</p>
            <p><strong>Registered Address:</strong> [REGISTERED ADDRESS]</p>
            <p><strong>Regulatory / Registration Details:</strong> [VERIFIED INFORMATION]</p>
          </div>
        </LegalSection>
      </div>
    </LegalDocument>
  );
}
