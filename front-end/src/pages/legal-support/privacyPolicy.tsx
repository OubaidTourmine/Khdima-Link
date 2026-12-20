import { LegalSection, PolicyDocument } from './LegalDocument';

export function PrivacyPolicy() {
  return (
    <PolicyDocument
      title="Privacy Policy"
      description="Learn what information KhdimaLink collects, who can access your CV and applications, and how to exercise your privacy rights."
      links={[
        { href: '#sec-4', label: 'Who sees my CV?' },
        { href: '#sec-9', label: 'Exercise my rights' },
        { href: '#sec-10', label: 'Cookies' },
        { href: '/terms', label: 'Terms of Service' },
      ]}
    >
      <LegalSection number={1} title="Who handles your information">
        <p>
          KhdimaLink manages the personal information you share when you create an account, apply for a job
          or recruit on behalf of a company. We use this information to connect candidates with hiring teams,
          coordinate interviews, protect accounts and resolve service issues.
        </p>
        <p>
          You can read this policy without signing in. For questions about a specific record or application,
          see <a href="#sec-9">how to make a privacy request</a>.
        </p>
      </LegalSection>

      <LegalSection number={2} title="Accounts and profiles">
        <p>
          Email registration requires a first name, last name, email address, password and account role.
          We use these details to identify your account, authenticate you and open the right workspace.
          Without them we cannot complete email registration.
        </p>
        <p>
          If you choose Google or 42, we receive a provider identifier, name and email address to match or
          create your account. We can also receive your 42 login. The provider handles your password.
        </p>
        <p>
          A candidate can add a professional title, phone number, location and summary. These fields are
          optional. You can edit them in your profile or leave them blank and still apply.
        </p>
      </LegalSection>

      <LegalSection number={3} title="Companies and invitations">
        <p>
          Company profiles, logos and published vacancies can be visible to visitors. Keep private contact
          information out of public descriptions. A company owner can enter a recruiter’s email to send an
          invitation. We use it to find the account and record the invitation and its outcome.
        </p>
        <p>
          If you join, the owner can see your name, email and company role to manage access. Declining
          the invitation leaves your account outside that company.
        </p>
      </LegalSection>

      <LegalSection number={4} title="CVs and applications">
        <p>
          Saving a PDF in your workspace lets you reuse it. To apply, you must select a CV and a job.
          You can leave the application note blank. We record the submission, its status and the recruiter’s decisions.
        </p>
        <p>
          <strong>Submitting gives authorized recruiters for that job access to your application.</strong>{' '}
          They can read your note and view or download the selected CV. Uploading a new CV does not
          replace the one attached to an earlier application. Removing a saved CV can leave it available
          through existing applications.
        </p>
        <p>
          Leave out national identity numbers, bank details, health information, religious or political views
          and other sensitive details. Do not include another person’s private contact details.
        </p>
      </LegalSection>

      <LegalSection number={5} title="Conversations and interviews">
        <p>
          For each conversation, we store the text, participants, timestamps and read status so the candidate
          and assigned recruiter can follow the discussion. We also store interview times, locations or meeting
          links, changes and outcomes. Participants receive relevant updates in their workspace.
        </p>
        <p>
          If you follow a meeting link, the meeting provider handles your visit under its own privacy rules.
          Check the destination before joining or sharing information.
        </p>
      </LegalSection>

      <LegalSection number={6} title="Storage and external services">
        <p>
          We store account records, recruitment information and uploaded files on the servers that run
          KhdimaLink. Authorized administrators may need access to resolve support requests, investigate
          security incidents or restore data after an interruption.
          We may disclose information when required by law.
        </p>
        <p>
          Pages load fonts, icons and sign-in software from Google. Even without signing in, these requests
          can send Google your IP address and browser details. Signing in with 42 also connects you to 42.
          These providers may process information outside Morocco. See{' '}
          <a href="https://policies.google.com/privacy">Google’s privacy policy</a> for its practices.
        </p>
      </LegalSection>

      <LegalSection number={7} title="Security and service logs">
        <p>
          HTTPS protects traffic between your browser and the application. We store a password hash for email
          accounts and encrypt authenticator secrets. Account roles and company membership limit access.
          Messages are stored on the server and do not have end-to-end encryption.
        </p>
        <p>
          To investigate errors and keep the service running, server logs can include IP addresses, request
          paths, times, browser details and response codes. Monitoring tools also measure availability and
          resource use. Use a trusted connection and sign out on shared devices.
        </p>
      </LegalSection>

      <LegalSection number={8} title="How long we keep your information">
        <p>
          We use account and recruitment records to maintain your workspace and application history.
          We must delete or anonymize personal data when it is no longer needed for these purposes, unless
          the law requires us to keep it. Profiles, applications and conversations have no automatic expiry
          date. Signing out or leaving a company does not erase these records.
        </p>
        <p>
          The scheduled database backups normally retain about seven days of copies. This period applies
          to backups only. A record removed from the live database can remain in an older backup until
          that copy expires. A recruiter’s previous download is separate from the platform copy.
        </p>
      </LegalSection>

      <LegalSection number={9} title="Your rights and how to contact us">
        <p>
          Under Morocco’s Law No. 09-08, you can ask whether we hold information about you, obtain access
          and request corrections. You can object on legitimate grounds and ask us to erase or block data
          processed unlawfully, including inaccurate or incomplete records.
        </p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Use our <a href="/contact-us">Contact Us</a> page to reach KhdimaLink. Identify your message as a privacy request.</li>
          <li>Identify the account and explain what you want to review, correct or remove. For an application, include the job title. We may need to verify your identity.</li>
          <li>Never send a password, verification code, identity document or full CV with the initial request.</li>
        </ol>
        <p>
          You can also <a href="https://www.cndp.ma/deposer-une-plainte/">file a complaint with Morocco’s data protection authority (CNDP)</a>.
          Its <a href="https://www.cndp.ma/conformite-des-sites-web/">website guidance</a> explains how Law No. 09-08 applies online.
        </p>
      </LegalSection>

      <LegalSection number={10} title="Cookies and sign-in choices">
        <p>
          The <code>refresh_token</code> cookie renews your session. By default it is a browser session
          cookie and the server token lasts up to seven days. Choosing <strong>Remember me</strong> lets
          the cookie persist for up to 30 days. Renewing the session can restart these periods.
        </p>
        <p>
          If you choose 42, the <code>oauth_state</code> cookie helps check that the returning sign-in
          request belongs to your browser. It lasts up to five minutes.
        </p>
        <p>
          Leave Remember me unchecked on shared devices. You can sign out and clear or block cookies in
          your browser’s site settings. Blocking them can prevent 42 sign-in or stop the site from keeping
          you signed in.
        </p>
      </LegalSection>
    </PolicyDocument>
  );
}
