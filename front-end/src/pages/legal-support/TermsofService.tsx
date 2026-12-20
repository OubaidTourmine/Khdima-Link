import { LegalSection, PolicyDocument } from './LegalDocument';

export function TermsOfService() {
  return (
    <PolicyDocument
      title="Terms of Service"
      description="These terms govern how candidates, recruiters and company owners use KhdimaLink to advertise vacancies, apply for jobs and manage recruitment."
      links={[
        { href: '#sec-2', label: 'Candidates' },
        { href: '#sec-3', label: 'Recruiters' },
        { href: '#sec-7', label: 'Report a problem' },
        { href: '/privacy-policy', label: 'Privacy Policy' },
      ]}
    >
      <LegalSection number={1} title="Using KhdimaLink">
        <p>
          By creating an account or using KhdimaLink, you agree to these terms. You must have the legal
          capacity to accept them or the required permission from your legal representative. Use an account
          you control and keep your registration details accurate.
        </p>
        <p>
          KhdimaLink provides tools for recruitment. Employers decide whom to interview and hire.
          Submitting an application does not guarantee an interview, a job offer or employment.
        </p>
      </LegalSection>

      <LegalSection number={2} title="Applying as a candidate">
        <ul className="list-disc space-y-2 pl-5">
          <li>Submit your own CV in PDF format. Describe your qualifications and experience accurately.</li>
          <li>Check the job, selected CV and optional note before submitting. Authorized recruiters for that job can download the submitted CV.</li>
          <li>Keep identity numbers, financial information and sensitive personal details out of profiles, documents and messages.</li>
        </ul>
        <p>
          <strong>Never pay to apply, secure an interview or receive an offer.</strong> If anyone requests
          money, bank information or a verification code, stop the conversation and <a href="#sec-7">report it</a>.
        </p>
      </LegalSection>

      <LegalSection number={3} title="Managing a company and recruiting">
        <p>
          You must have permission to represent a company and publish vacancies on its behalf.
          Company owners must invite only authorized recruiters, grant access appropriate to each role and
          remove access when a recruiter leaves. A recruiter may accept or decline an invitation.
        </p>
        <p>
          Describe the role and selection criteria clearly. Assess candidates on relevant skills and
          experience. Do not discriminate on grounds such as sex, disability, religion, marital status,
          national or social origin, political opinion or union membership.
        </p>
        <p>
          Never charge candidates fees, directly or indirectly. Do not publish deceptive vacancies,
          collect irrelevant personal details, sell CVs or reuse applicant information for marketing.
          Keep downloaded documents private and remove them when their permitted purpose ends.
        </p>
      </LegalSection>

      <LegalSection number={4} title="Messages and interviews">
        <p>
          Once a candidate is shortlisted, the candidate and assigned recruiter can discuss the application.
          Keep messages professional and relevant. If the recruiter rejects an application, the conversation
          becomes read-only.
        </p>
        <p>
          Check interview times, time zones and locations before confirming arrangements. Tell the other
          participant about changes promptly. Share meeting links only with intended participants and check
          the provider’s terms before joining.
        </p>
      </LegalSection>

      <LegalSection number={5} title="Your content and personal data">
        <p>
          You keep your rights in the material you provide. You authorize KhdimaLink to store, display and share it
          to the people who need it for the features you use. Only share text, documents and logos you are
          entitled to use. Respect the confidentiality of other participants’ information.
        </p>
        <p>
          The KhdimaLink team uses account details to manage access and shares relevant applications,
          messages and interview details with the participants involved. Under Moroccan Law No. 09-08,
          you can access and correct your information and object to processing on legitimate grounds.
          See the <a href="/privacy-policy">Privacy Policy</a> for recipients, retention and cookies, or{' '}
          <a href="/privacy-policy#sec-9">contact the team about your data</a>.
        </p>
      </LegalSection>

      <LegalSection number={6} title="Account security and fair use">
        <p>
          Keep your password and sign-in codes private. Sign out when you finish on a shared device.
          Do not access another person’s account, bypass role restrictions, collect profiles in bulk,
          send spam, harass participants, upload harmful files or interfere with the service.
        </p>
        <p>
          KhdimaLink may suspend access to protect participants, investigate misuse or comply with a legal
          obligation. A company owner can remove a recruiter from the company. This ends that membership
          and leaves the underlying account in place.
        </p>
      </LegalSection>

      <LegalSection number={7} title="Reporting a problem or closing an account">
        <p>
          Use the <a href="/contact-us">Contact Us</a> page to report a suspicious listing, message or
          sign-in. You can also request a review of an account suspension or ask to close your account.
        </p>
        <p>
          Give the job title or account name, what happened and the approximate time. Do not send passwords,
          sign-in codes or copies of other people’s CVs. For removal of stored information, follow the{' '}
          <a href="/privacy-policy#sec-9">privacy request process</a>.
        </p>
      </LegalSection>

      <LegalSection number={8} title="Availability and changes">
        <p>
          Maintenance or technical issues may temporarily interrupt access to KhdimaLink. External
          sign-in and meeting services have their own terms and may also be unavailable.
        </p>
        <p>
          We may update these terms as the service or applicable laws change. The date at the top of this
          page shows when we last revised them.
        </p>
      </LegalSection>

      <LegalSection number={9} title="Moroccan law and disputes">
        <p>
          Moroccan law governs these terms, including applicable protections for personal data and
          equal treatment in recruitment. The rules above reflect the principles of the{' '}
          <a href="https://adala.justice.gov.ma/api/uploads/2024/04/30/code%20du%20travail-1714463246806.pdf#page=163">
            Moroccan Labour Code (Law No. 65-99)
          </a>.
        </p>
        <p>
          You can raise a dispute with KhdimaLink or seek help from the competent authority or
          court. These terms preserve your mandatory legal rights and any responsibilities that cannot
          lawfully be excluded.
        </p>
      </LegalSection>
    </PolicyDocument>
  );
}
