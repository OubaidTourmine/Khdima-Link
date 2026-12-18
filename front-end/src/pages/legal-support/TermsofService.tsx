import { LegalDocument, LegalSection } from './LegalDocument';

export function TermsOfService() {
  return (
    <LegalDocument
      title="Terms of Service"
      description="Understand the rules and responsibilities for using KhdimaLink."
    >
      <div className="pb-7 mb-9 border-b border-outline-variant/25 space-y-3">
        <p>Welcome to KhdimaLink.</p>
        <p>
          KhdimaLink is a recruitment platform that helps candidates discover job opportunities
          and helps recruiters manage job applications and hiring activities.
        </p>
        <p>These Terms of Service explain the rules and responsibilities for using the platform.</p>
      </div>

      <div className="space-y-9 [&_strong]:font-semibold [&_strong]:text-[#10131A]">
        <LegalSection number={1} title="Acceptance of Terms">
          <p>By creating an account or using KhdimaLink, you agree to follow these Terms of Service and any applicable laws.</p>
          <p>If you do not agree, you should not create an account or continue using the platform.</p>
          <p className="text-sm text-[#606A7B]">
            When registering on the Sign Up page, users confirm their agreement to these Terms of Service and the Privacy Policy before creating an account.
          </p>
        </LegalSection>

        <LegalSection number={2} title="Account Eligibility">
          <p>To use KhdimaLink, you must:</p>
          <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
            <li>Provide accurate and complete registration information.</li>
            <li>Meet the applicable eligibility requirements: <strong>[MINIMUM AGE / ELIGIBILITY REQUIREMENT — TO BE CONFIRMED]</strong>.</li>
            <li>Use the platform strictly for legitimate recruitment activities.</li>
          </ul>
        </LegalSection>

        <LegalSection number={3} title="Candidate Responsibilities">
          <p>Candidates using KhdimaLink are responsible for:</p>
          <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
            <li>Providing accurate profile information, including skills, experience, education, and projects.</li>
            <li>Uploading CVs they own or have permission to use.</li>
            <li>Submitting truthful job applications and optional application notes.</li>
            <li>Keeping their account credentials secure.</li>
            <li>Communicating professionally with recruiters and attending or managing interviews responsibly.</li>
          </ul>
          <p className="text-sm text-[#606A7B]">Submitting a job application does not guarantee an interview or an employment offer.</p>
        </LegalSection>

        <LegalSection number={4} title="Recruiter Responsibilities">
          <p>Recruiters using KhdimaLink are responsible for:</p>
          <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
            <li>Providing accurate company information and publishing legitimate job opportunities.</li>
            <li>Using candidate profiles, CVs, and application notes strictly for authorized recruitment purposes.</li>
            <li>Reviewing applications fairly and lawfully, and respecting candidate privacy.</li>
            <li>Communicating professionally, scheduling interviews accurately, and maintaining appropriate recruitment decisions.</li>
          </ul>
          <p><strong>Recruiters must not misuse, sell, or share candidate CVs or personal information outside authorized hiring workflows.</strong></p>
        </LegalSection>

        <LegalSection number={5} title="Job Postings">
          <p>Recruiters are solely responsible for the accuracy and legality of their job descriptions and postings.</p>
          <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
            <li>Job postings must be accurate, current, and lawful.</li>
            <li>Misleading, fraudulent, or unauthorized job postings are prohibited.</li>
            <li>KhdimaLink may take action on postings that violate applicable rules, subject to the platform's moderation capabilities.</li>
          </ul>
        </LegalSection>

        <LegalSection number={6} title="Job Applications">
          <p>KhdimaLink supports the following recruitment workflow:</p>
          <ol className="list-decimal pl-5 space-y-1 text-[#606A7B]">
            <li>A candidate discovers a job and submits an application with a CV and optional note.</li>
            <li>The recruiter reviews the application and may shortlist or reject the candidate.</li>
            <li>Shortlisted candidates may communicate with the recruiter via platform messaging.</li>
            <li>The recruiter may schedule an interview and make a final hiring decision.</li>
          </ol>
          <p className="text-sm text-[#606A7B]">
            Submitting an application does not guarantee an interview, job offer, or employment.
            Hiring decisions belong solely to the relevant hiring organization, subject to applicable law.
          </p>
        </LegalSection>

        <LegalSection number={7} title="Messaging Rules">
          <p>Messaging on KhdimaLink is enabled after a candidate is shortlisted. When using messaging:</p>
          <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
            <li>Messages must relate to legitimate recruitment activities.</li>
            <li>Users must communicate respectfully; harassment, impersonation, spam, fraud, and abusive behavior are prohibited.</li>
            <li>Users must not send malicious or unauthorized attachments, and remain responsible for information they choose to share in conversations.</li>
          </ul>
        </LegalSection>

        <LegalSection number={8} title="Interviews and Hiring Decisions">
          <p>
            Recruiters can schedule interviews through KhdimaLink, and candidates receive the
            scheduled interview details (date, time, type, and meeting link or location).
          </p>
          <p className="text-[#606A7B]">
            Both participants are responsible for managing attendance and timely communication.
            Recruiters manage final hiring decisions; KhdimaLink provides tools to support this process
            and does not make hiring decisions or guarantee a job offer or successful hire.
          </p>
        </LegalSection>

        <LegalSection number={9} title="Profiles, CVs, and Uploaded Content">
          <p>
            Users retain ownership of their CVs, profile details, company profiles, and job postings.
            By uploading or submitting content on KhdimaLink, you represent that you own or have permission
            to use it, and you allow KhdimaLink to process and display that content as needed to provide
            the platform's recruitment features.
          </p>
          <p className="text-[#606A7B]">Users must avoid uploading misleading information or malicious files, and must respect other people's privacy and rights.</p>
        </LegalSection>

        <LegalSection number={10} title="Account Security">
          <p>
            Users should protect their login credentials, use their accounts responsibly, and
            promptly report any suspected unauthorized access using <strong>[SUPPORT CONTACT]</strong>.
          </p>
        </LegalSection>

        <LegalSection number={11} title="Prohibited Activities">
          <p>The following activities are prohibited on KhdimaLink:</p>
          <ul className="list-disc pl-5 space-y-1 text-[#606A7B]">
            <li>Creating fake or misleading accounts, or impersonating candidates or employers.</li>
            <li>Publishing fraudulent job offers or misusing candidate information.</li>
            <li>Harassment or discrimination prohibited by applicable law.</li>
            <li>Spam, malicious attachments, unauthorized access to accounts or systems, or attempts to disrupt the platform.</li>
          </ul>
        </LegalSection>

        <LegalSection number={12} title="Suspension and Account Termination">
          <p>KhdimaLink may limit, suspend, or terminate account access due to violations of these Terms, fraud or abuse, security issues, or legal obligations.</p>
          <p className="text-[#606A7B]">
            Users can request account deletion through the Privacy &amp; Security settings where supported.{' '}
            <strong>[CONFIRM EXACT ACCOUNT DELETION PROCESS AND RETENTION IMPACT BEFORE PUBLICATION]</strong>
          </p>
        </LegalSection>

        <LegalSection number={13} title="Service Availability">
          <p>
            KhdimaLink may experience temporary interruptions or scheduled maintenance, and certain
            features may depend on external technical services. We may update or modify platform
            features over time and do not guarantee uninterrupted availability.
          </p>
        </LegalSection>

        <LegalSection number={14} title="Recruitment Disclaimer">
          <div className="rounded-xl bg-primary-container/30 border border-primary-container p-5 space-y-2">
            <p><strong>KhdimaLink provides tools that help candidates and recruiters connect and manage recruitment activities.</strong></p>
            <p>Using KhdimaLink does not guarantee that a candidate will receive an interview, a job offer, or employment, or that a recruiter will successfully hire a candidate.</p>
          </div>
        </LegalSection>

        <LegalSection number={15} title="Legal Responsibilities and Limitations">
          <p>
            To the extent permitted by applicable law, KhdimaLink is responsible for operating the
            platform with reasonable care, while users remain responsible for their own content,
            job postings, applications, and hiring decisions. Nothing in these Terms limits
            responsibilities that cannot lawfully be excluded under applicable law.
          </p>
          <p className="text-sm">
            <strong>[LEGAL REVIEW REQUIRED BEFORE PUBLICATION: Align liability caps and statutory consumer/business provisions with the confirmed operating entity and jurisdiction.]</strong>
          </p>
        </LegalSection>

        <LegalSection number={16} title="Changes to These Terms">
          <p>
            We may update these Terms of Service when platform features or legal requirements change.
            The current approved version and effective date will be made available on this page.{' '}
            <strong>[CONFIRM WHETHER MATERIAL CHANGE NOTIFICATIONS ARE SENT BY EMAIL OR IN-APP]</strong>
          </p>
        </LegalSection>

        <LegalSection number={17} title="Governing Law">
          <p>
            These Terms of Service are governed by the laws of <strong>[APPLICABLE JURISDICTION — TO BE CONFIRMED]</strong>,
            under the operation of <strong>[LEGAL ENTITY]</strong>. <strong>[LEGAL REVIEW REQUIRED BEFORE PUBLICATION]</strong>
          </p>
        </LegalSection>
      </div>
    </LegalDocument>
  );
}
